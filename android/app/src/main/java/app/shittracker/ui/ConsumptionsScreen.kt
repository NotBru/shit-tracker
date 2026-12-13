package app.shittracker.ui

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.shittracker.ConsumptionEditorReply
import app.shittracker.ConsumptionsView
import app.shittracker.Core
import app.shittracker.FoodLabel
import app.shittracker.SaveReply
import app.shittracker.bool
import app.shittracker.get
import app.shittracker.js
import app.shittracker.objects
import app.shittracker.pairs
import app.shittracker.str
import app.shittracker.with
import app.shittracker.withAt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.TextStyle

// Consumptions, native: a port of app/src/screens/Consumptions.jsx. The list and the editor's numbers come from the
// web app (native/core.js consumptions, consumptionEditor; the editor's logic is app/src/consumptionForm.js).

/**
 * The consumption editor, stashed while "+ register food" makes a new food over it (consumptionForm.js
 * stashForNewFood): back on `route`, the editor opens again as it was, the new food (`created`, once it's saved) picked.
 * In memory only.
 */
class StashedConsumption(val route: String, val consumption: JsonObject, val form: JsonObject, var created: JsonElement? = null) {
    /** The editor's opening args (core.js consumptionEditor): the stashed form, with the new food picked. */
    fun open() = js("consumption" to consumption, "form" to form, "event" to created?.let { listOf("pick", it) })
}

object ConsumptionStash {
    var stashed: StashedConsumption? = null
    /** The editor stashed on `route`, taken off; null if none. */
    fun take(route: String): JsonObject? = stashed?.takeIf { it.route == route }?.also { stashed = null }?.open()
}

/** A day's consumptions. `editing`: the editor's opening args (core.js consumptionEditor), or null. */
@Composable
fun ConsumptionsScreen(view: ConsumptionsView?, core: Core, route: String, editing: JsonObject?, onEdit: (JsonObject?) -> Unit) {
    val context = LocalContext.current
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    Box(Modifier.fillMaxSize()) {
        ScreenFrame(tr("Consumptions"), view?.user, onBack = core::back, right = {
            RoundIconButton(tr("Pick day"), { view?.let { v -> pickDate(context, v.day) { core.replace("/consumptions?day=$it") } } }) { Text("📅", fontSize = 18.sp) }
        }) {
            if (view != null) {
                Row(Modifier.fillMaxWidth().padding(bottom = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                    RoundIconButton(tr("Previous day"), { core.replace(view.prev) }) { Chevron() }
                    Text(view.title, color = C.text, fontWeight = FontWeight.SemiBold)
                    RoundIconButton(tr("Next day"), { core.replace(view.next) }) { Chevron(rotation = 180f) }
                }
                AddRow(tr("+ add consumption"), { onEdit(js("day" to view.day)) })
                for (row in view.rows) {
                    ListCard({ core.go(row.open) }, onDelete = {
                        ask = Asking(row.ask, tr("Delete")) { scope.launch { core.call("deleteConsumption", JsonPrimitive(row.id)) } }
                    }) {
                        MainLine(row.label, row.line, row.made)
                        MacroText(row.macros)
                    }
                }
            }
        }
        if (editing != null) ConsumptionEditorSheet(core, route, editing, onClose = { onEdit(null) })
    }
    ask?.Show { ask = null }
}

/** An alert (no [confirm]) or a question, as the web app's alert() and confirm(); [onCancel] when answered no. */
class Asking(val text: String, val confirm: String? = null, val danger: Boolean = confirm == tr("Delete"), val onCancel: () -> Unit = {}, val onConfirm: () -> Unit = {}) {
    @Composable
    fun Show(onDismiss: () -> Unit) = Ask(text, onDismiss, confirm, danger, onCancel = onCancel, onConfirm = onConfirm)
}

/**
 * Consumptions.jsx ConsumptionEditor, the add/edit sheet. `open`: core.js consumptionEditor's opening args ({id} or
 * {day}, or a stash's [StashedConsumption.open]). The form is kept here as typed; the web app says what it adds up to
 * after each change. `route`: the screen it's over, for "+ register food" to come back to.
 */
@Composable
fun ConsumptionEditorSheet(core: Core, route: String, open: JsonObject, onClose: () -> Unit, onDeleted: () -> Unit = onClose) {
    var reply by remember(open) { mutableStateOf<ConsumptionEditorReply?>(null) }
    var form by remember(open) { mutableStateOf<JsonObject?>(null) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    val ser = ConsumptionEditorReply.serializer()

    LaunchedEffect(open) {
        try {
            val r = core.get(ser, "consumptionEditor", open)
            reply = r
            form = r.form
        } catch (e: CancellationException) { throw e } catch (e: Exception) {
            ask = Asking(e.message ?: tr("Couldn't open it."))
            onClose()
        }
    }
    LaunchedEffect(form) {
        val r = reply ?: return@LaunchedEffect
        val f = form ?: return@LaunchedEffect
        if (f == r.form) return@LaunchedEffect
        try { reply = core.get(ser, "consumptionEditor", js("consumption" to r.consumption, "form" to f)).copy(form = f) }
        catch (e: CancellationException) { throw e } catch (_: Exception) {}
    }
    var newComponent by remember { mutableStateOf<Int?>(null) } // "+ add component": the row the cursor goes to
    val r = reply
    val f = form
    if (r == null || f == null) return
    val v = r.view
    val args = { js("consumption" to r.consumption, "form" to f) }
    // Boxes still holding the food's last consumption (consumptionForm.js pickItem): in italics; typed in, they're
    // the user's; tapped (focused), blanked.
    val prefilled = f["prefilled"] as? JsonObject
    fun pre(key: String) = (prefilled?.get(key) as? JsonPrimitive)?.booleanOrNull == true
    fun set(key: String, value: Any?) {
        form = f.with(key, value).let { if (pre(key)) it.with("prefilled", JsonObject(prefilled!! + (key to JsonPrimitive(false)))) else it }
    }
    val blank = { key: String -> { focused: Boolean -> if (focused && pre(key)) set(key, "") } }
    fun style(key: String) = TextStyle(color = C.text, fontSize = 16.sp, fontStyle = if (pre(key)) FontStyle.Italic else FontStyle.Normal)
    fun event(name: String, arg: Any? = null) = scope.launch {
        runCatching { core.get(ser, "consumptionEditor", js("consumption" to r.consumption, "form" to f, "event" to listOf(name, arg))) }
            .onSuccess { reply = it; form = it.form }
    }
    fun save(confirmed: Boolean = false): Unit { scope.launch {
        val s = runCatching { core.get(SaveReply.serializer(), "saveConsumption", args(), JsonPrimitive(confirmed)) }
            .getOrElse { SaveReply(alert = tr("Couldn't save: {error}", "error" to it.message)) }
        when {
            s.alert != null -> ask = Asking(s.alert)
            s.confirm != null -> ask = Asking(s.confirm, tr("Save")) { save(true) }
            s.done -> onClose()
        }
    } }
    val search: suspend (String) -> List<FoodLabel> = { q -> core.get(ListSerializer(FoodLabel.serializer()), "foodSearch", JsonPrimitive(q), v.search) }
    val concoction = f.bool("concoction")

    SheetOverlay(onClose) {
        SheetTitle(v.title)
        Field(tr("Date and time")) { DateTimeBox(f.str("datetime")) { set("datetime", it) } }
        if (v.isNew) CheckRow(concoction, tr("New concoction (made at this time)")) { event("concoction", it) }
        if (concoction) {
            Field(tr("Name")) { TextBox(f.str("name"), { set("name", it) }) }
            Field(tr("Brand")) { TextBox(f.str("brand"), { set("brand", it) }) }
            Field(tr("Attributes")) { AttributesEditor(f.pairs("attributes")) { set("attributes", it) } }
            H3(tr("Components"))
            val comps = f.objects("components")
            val searchFocus = remember { HashMap<Int, FocusRequester>() }
            FocusNewRow(newComponent, comps.size, searchFocus) { newComponent = null }
            comps.forEachIndexed { i, c ->
                ComponentCard(c, v.components.getOrNull(i), search, { event("component", listOf(i, it)) },
                    { key, value -> form = f.withAt("components", i, js(key to value)) }, { event("removeComponent", i) },
                    searchFocus = searchFocus.getOrPut(i) { FocusRequester() })
            }
            // The cursor goes to the new component's search box; its list is brought into view (FoodPicker).
            AddRow(tr("+ add component"), { newComponent = comps.size; event("addComponent") })
            v.total?.let { Muted(it, size = 13.sp) }
        } else {
            Field(tr("Item")) {
                FoodPicker(v.item, search, { event("pick", it) }, onRegister = { text ->
                    ConsumptionStash.stashed = StashedConsumption(route, r.consumption, f)
                    core.go("/foods/new?for=consumption${if (text.isNotEmpty()) "&name=${Uri.encode(text)}" else ""}")
                })
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
            Field(v.amountLabel, Modifier.weight(1f)) {
                TextBox(f.str("amount"), { set("amount", it) }, placeholder = v.amountPlaceholder, decimal = true, onFocus = blank("amount"), textStyle = style("amount"))
            }
            Field("± Δ", Modifier.weight(1f)) { DeltaBox(f.str("amountDelta"), v.deltaPlaceholder, { set("amountDelta", it) }, onFocus = blank("amountDelta"), italic = pre("amountDelta")) }
            Field(tr("Unit"), Modifier.weight(1f)) { UnitCombo(v.units, f.str("unit"), { set("unit", it) }, onFocus = blank("unit"), italic = pre("unit")) }
        }
        if (v.ownFood) Field(tr("Entry error, % (how far the food may be from what's eaten; 0 if it's the product on the label)")) {
            TextBox(f.str("entryError"), { set("entryError", it) }, placeholder = v.entryErrorPlaceholder, decimal = true, onDone = { save() },
                onFocus = blank("entryError"), textStyle = style("entryError"))
        }
        // Where it was made: the food's own by default (its editor), this meal's to change.
        if (v.spendOptions.isNotEmpty()) Field(tr("Spend category")) {
            val sc = f.str("spendCategory")
            SelectBox(v.spendOptions.firstOrNull { it.value == sc }?.label ?: "", v.spendOptions, sc, { set("spendCategory", it) }, searchable = false)
        }
        if (concoction) Field(tr("Expires after (days)")) {
            TextBox(f.str("expiresAfterDays"), { set("expiresAfterDays", it) }, placeholder = v.expiryPlaceholder, decimal = true)
        }
        v.max?.let { PillButton(it, { event("max") }, Modifier.fillMaxWidth(), bg = C.panel, fg = C.text) }
        v.preview?.let { MacroText(it, 16.sp) }
        v.details?.let { DetailsDropdown(it) }
        SheetActions(v.save, { save() }, onClose, onDelete = if (v.isNew) null else ({
            ask = Asking(tr("Delete this entry?"), tr("Delete")) {
                scope.launch {
                    runCatching { core.call("deleteConsumption", r.consumption["id"] ?: JsonNull) }
                    onDeleted()
                }
            }
        }))
    }
    ask?.Show { ask = null }
}
