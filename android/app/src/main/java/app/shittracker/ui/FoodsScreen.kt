package app.shittracker.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.shittracker.Core
import app.shittracker.EditorComponent
import app.shittracker.FoodEditorReply
import app.shittracker.FoodInfoView
import app.shittracker.FoodLabel
import app.shittracker.FoodsView
import app.shittracker.SaveReply
import app.shittracker.SelectOption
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
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject

// Foods, native: a port of app/src/screens/Foods.jsx (the list, the editor) and FoodInfo.jsx (its Info tab). Data:
// core.js foods, foodEditor, foodInfo; the editor's logic is app/src/foodForm.js.

/** The Foods list: a search box, tr("+ add new food"), the foods found. */
@Composable
fun FoodsScreen(view: FoodsView?, query: String, onQuery: (String) -> Unit, core: Core) {
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize().background(C.bg)) {
        TopBar(tr("Foods"), onBack = core::back)
        LazyColumn(Modifier.weight(1f).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(bottom = 32.dp)) {
            item { TextBox(query, onQuery, Modifier.padding(bottom = 4.dp), placeholder = tr("Search foods…"), imeAction = androidx.compose.ui.text.input.ImeAction.Search) }
            item { AddRow(tr("+ add new food"), { core.go("/foods/new") }) }
            items(view?.rows ?: emptyList(), key = { it.id }) { r ->
                // A reference database's food is read-only: nothing to delete (its slot kept, so the rows line up).
                ListCard({ core.go("/foods/${r.id}") }, onDelete = if (r.readOnly) null else ({
                    ask = Asking(tr("Delete this food? Consumptions and recipes using it will show it as missing."), tr("Delete")) {
                        scope.launch { runCatching { core.call("deleteFood", JsonPrimitive(r.id)) } }
                    }
                }), trashGap = r.readOnly) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(buildAnnotatedString {
                            append(r.label)
                            if (r.recipe) withStyle(SpanStyle(color = C.muted, fontSize = 13.sp)) { append(" · ${tr("recipe")}") }
                            if (r.conflict) withStyle(SpanStyle(color = C.warn, fontSize = 13.sp)) { append(" · ⚠ ${tr("same ID")}") }
                        }, Modifier.weight(1f), color = C.text)
                        Text(r.per, color = C.muted)
                    }
                    r.made?.let { Tag(it) }
                    MacroText(r.macros)
                }
            }
        }
    }
    ask?.Show { ask = null }
}

/**
 * A recipe's or concoction's component (Foods.jsx, Consumptions.jsx): the food picker, then amount, ± Δ, unit, ε,
 * ×, and what it brings in. `c` is the form's component; `cv`, what the web app says of it.
 */
@Composable
fun ComponentCard(
    c: JsonObject,
    cv: EditorComponent?,
    search: suspend (String) -> List<FoodLabel>,
    onPick: (String) -> Unit,
    set: (String, Any?) -> Unit,
    onRemove: () -> Unit,
    onCreate: ((String) -> Unit)? = null,
    searchFocus: FocusRequester? = null,
) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        FoodPicker(cv?.item, search, onPick, bg = C.bg, onCreate = onCreate, focusRequester = searchFocus)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Top) {
            TextBox(c.str("amount"), { set("amount", it) }, Modifier.weight(1f), placeholder = tr("amount"), decimal = true, bg = C.bg,
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 12.dp))
            DeltaBox(c.str("amountDelta"), cv?.deltaPlaceholder ?: tr("auto"), { set("amountDelta", it) }, Modifier.weight(0.8f), bg = C.bg)
            UnitCombo(cv?.units, c.str("unit"), { set("unit", it) }, Modifier.weight(1f), bg = C.bg)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            EntryErrorChip(cv?.entryError ?: "", { set("entryError", it) }, bg = C.bg)
            Box(Modifier.weight(1f)) { MacroText(cv?.macros) }
            RoundIconButton(tr("Remove"), onRemove) { Text("×", color = C.text, fontSize = 20.sp) }
        }
    }
}

/** A form stashed while a new component is made from it ("+" beside a component's search box; Foods.jsx `parents`). */
class StashedFood(val route: String, val name: String, val form: JsonObject, val extraShown: List<String>, val index: Int) {
    var created: JsonElement? = null
}

/** The stack of stashed forms: the new food's own may stash another. In memory only, as on the web. */
object FoodStash {
    val parents = ArrayList<StashedFood>()
}

/**
 * A food: Edit and Info tabs (a new one: the form only). `route`: the current route, to find a form stashed on it;
 * `nested` ("in"): the new food is a component of the form stashed at that depth; `name`: what was typed for it.
 */
@Composable
fun FoodScreen(core: Core, id: String, route: String, info: Boolean, nutrient: String?, nested: Int?, name: String?, log: String? = null, forLog: Boolean = false) {
    val isNew = id == "new"
    val parent = nested?.let { FoodStash.parents.getOrNull(it - 1) }
    var reply by remember(id, nested) { mutableStateOf<FoodEditorReply?>(null) }
    var form by remember(id, nested) { mutableStateOf<JsonObject?>(null) }
    var extraShown by remember(id, nested) { mutableStateOf(listOf<String>()) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    var focusNutrient by remember { mutableStateOf<String?>(null) }
    var newUnit by remember { mutableStateOf<Int?>(null) } // "+ add unit" / "+ add component": the row the cursor goes to
    var newComponent by remember { mutableStateOf<Int?>(null) }
    // The Info tab's 🖨: its nutrition label, starting at the consumption `log` (if opened from one), else at the
    // tab's amount (`infoAmount`).
    var printing by remember { mutableStateOf(false) }
    var infoAmount by remember(id) { mutableStateOf("" to "") }
    val scope = rememberCoroutineScope()
    val ser = FoodEditorReply.serializer()
    val base = js("id" to id, "name" to name)
    fun args(extra: Map<String, Any?> = emptyMap()) = JsonObject(base + js("form" to form, "extraShown" to extraShown) + js(*extra.toList().toTypedArray()))

    LaunchedEffect(reply == null) {
        if (reply != null) return@LaunchedEffect
        // Back from a new component: this form as it was, with the food made (if saved) set as that component.
        val restored = FoodStash.parents.lastOrNull()?.takeIf { it.route == route }
        try {
            if (restored != null) {
                FoodStash.parents.removeAt(FoodStash.parents.size - 1)
                extraShown = restored.extraShown
                form = restored.form
                val r = core.get(ser, "foodEditor", JsonObject(base + js("form" to restored.form, "extraShown" to restored.extraShown,
                    "event" to restored.created?.let { listOf("created", listOf(restored.index, it)) })))
                reply = r
                form = r.form
            } else {
                val r = core.get(ser, "foodEditor", base)
                reply = r
                form = r.form
            }
        } catch (e: CancellationException) { throw e } catch (e: Exception) { ask = Asking(e.message ?: tr("Couldn't open it.")) }
    }
    LaunchedEffect(form, extraShown) {
        val r = reply ?: return@LaunchedEffect
        if (form == null || (form == r.form && extraShown.isEmpty())) return@LaunchedEffect
        try { reply = core.get(ser, "foodEditor", args()).copy(form = form) } catch (e: CancellationException) { throw e } catch (_: Exception) {}
    }
    fun event(name: String, arg: Any? = null) = scope.launch {
        runCatching { core.get(ser, "foodEditor", args(mapOf("event" to listOf(name, arg)))) }.onSuccess { reply = it; form = it.form }
    }
    fun save() = scope.launch {
        val s = runCatching { core.get(SaveReply.serializer(), "saveFood", args()) }.getOrElse { SaveReply(alert = tr("Couldn't save: {error}", "error" to it.message)) }
        if (s.alert != null) { ask = Asking(s.alert); return@launch }
        // Made as a component: the parent (next back) picks it up.
        if (isNew && parent != null) FoodStash.parents.lastOrNull()?.created = s.id
        // Made from a consumption's editor ("+ register food"): it picks it up.
        if (isNew && forLog) ConsumptionStash.stashed?.created = s.id
        core.back()
    }

    val r = reply
    val v = r?.view
    val title = when { parent != null -> tr("New component"); v == null -> ""; v.missing -> tr("Edit food"); else -> v.title }
    val subtitle = parent?.let { if (it.name.isNotEmpty()) tr("for “{name}”", "name" to it.name) else tr("for the new food") } ?: if (isNew && forLog) tr("for the consumption") else null
    val context = LocalContext.current
    Box(Modifier.fillMaxSize()) {
        ScreenFrame(title, subtitle, onBack = core::back, gap = 12.dp, right = if (info && v?.missing == false) ({ PrinterButton { printing = true } }) else null) {
            if (v == null) return@ScreenFrame
            if (v.missing) { Muted(tr("Food not found (deleted?)."), size = 16.sp); return@ScreenFrame }
            if (!isNew) Segmented(listOf(tr("Edit"), tr("Info")), if (info) 1 else 0, { i ->
                core.replace("/foods/$id" + listOfNotNull(if (i == 1) "tab=info" else null, nutrient?.let { "nutrient=$it" }, log?.let { "log=${Uri.encode(it)}" })
                    .joinToString("&").let { if (it.isEmpty()) "" else "?$it" })
            })
            v.sameId?.let { ids ->
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("⚠ " + (if (ids.size > 1) tr("Same ID as {n} other foods with different values:", "n" to ids.size) else tr("Same ID as another food with different values:")), color = C.warn, fontSize = 13.sp)
                }
                ids.forEach { o -> LinkButton("#$o", { core.go("/foods/$o") }) }
            }
            if (info) { FoodInfoTab(core, id, nutrient) { per, unit -> infoAmount = per to unit }; return@ScreenFrame }
            val f = form ?: return@ScreenFrame
            fun set(key: String, value: Any?) { form = f.with(key, value) }
            val search: suspend (String) -> List<FoodLabel> = { q -> core.get(ListSerializer(FoodLabel.serializer()), "foodSearch", JsonPrimitive(q), v.search) }

            v.copyNote?.let { Muted(it, size = 13.sp) }
            v.external?.let { ext ->
                // Save also sits up here, smaller, so a prefilled draft can be saved without scrolling.
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PillButton(tr("Search external databases…"), { core.go(ext) }, Modifier.weight(1f), bg = C.panel, fg = C.text, padding = PaddingValues(12.dp), fontSize = 15.sp)
                    PillButton(tr("Save"), { save() }, padding = PaddingValues(horizontal = 18.dp, vertical = 12.dp))
                }
            }
            v.source?.let { src ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    val from = tr("From {source}").split("{source}")
                    Text(from[0], color = C.muted, fontSize = 13.sp)
                    Text(src.text, Modifier.weight(1f, fill = false).clickable { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(src.href))) }, color = C.accent, fontSize = 13.sp)
                    Text("${from.getOrElse(1) { "" }} ", color = C.muted, fontSize = 13.sp)
                    LinkButton(tr("unlink"), { event("unlink") })
                }
            }
            Field(tr("Name")) { TextBox(f.str("name"), { set("name", it) }) }
            Field(tr("Brand")) { TextBox(f.str("brand"), { set("brand", it) }) }
            Field(tr("Attributes")) { AttributesEditor(f.pairs("attributes")) { set("attributes", it) } }

            H3(tr("Units"))
            val units = f.objects("units")
            val unitFocus = remember { HashMap<Int, FocusRequester>() }
            FocusNewRow(newUnit, units.size, unitFocus) { newUnit = null }
            units.forEachIndexed { i, u ->
                val ph = v.units.getOrNull(i)
                fun setU(key: String, value: String) { form = f.withAt("units", i, js(key to value)) }
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    // Two lines: "1 ± Δ slice ×" / "= 30 ± Δ g".
                    for (side in listOf("from", "to")) Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(if (side == "to") "=" else "", Modifier.width(14.dp), color = C.muted)
                        val pad = PaddingValues(horizontal = 8.dp, vertical = 10.dp)
                        TextBox(u.str("${side}Amount"), { setU("${side}Amount", it) }, Modifier.weight(1f), decimal = true, bg = C.bg, contentPadding = pad)
                        DeltaBox(u.str("${side}Delta"), (if (side == "from") ph?.fromPlaceholder else ph?.toPlaceholder) ?: tr("auto"), { setU("${side}Delta", it) }, Modifier.weight(0.8f), bg = C.bg)
                        TextBox(u.str("${side}Unit"), { setU("${side}Unit", it) }, Modifier.weight(1f), placeholder = if (side == "from") tr("slice") else tr("unit"), bg = C.bg, capitalize = false, contentPadding = pad,
                            focusRequester = if (side == "from") unitFocus.getOrPut(i) { FocusRequester() } else null)
                        if (side == "from") RoundIconButton(tr("Remove"), { event("removeUnit", i) }) { Text("×", color = C.text, fontSize = 20.sp) }
                        else Box(Modifier.size(40.dp))
                    }
                }
            }
            // The cursor goes to the new unit's name ("slice"): its "1 ± 0" is filled in (Foods.jsx `pressable`).
            AddRow(tr("+ add unit"), { newUnit = units.size; event("addUnit") })
            Muted("g/kg/mg/oz/lb and ml/l/cl/dl/tsp/tbsp/cup convert automatically.", size = 13.sp)

            CheckRow(f.bool("isMade"), tr("Made at a specific time (concoction)")) { set("isMade", it) }
            if (f.bool("isMade")) {
                Field(tr("Made at")) { DateTimeBox(f.str("madeAt")) { set("madeAt", it) } }
                Field(tr("Expires after (days)")) { TextBox(f.str("expiresAfterDays"), { set("expiresAfterDays", it) }, placeholder = v.expiryPlaceholder, decimal = true) }
            }

            H3(tr("Components"))
            val components = f.objects("components")
            val searchFocus = remember { HashMap<Int, FocusRequester>() }
            FocusNewRow(newComponent, components.size, searchFocus) { newComponent = null }
            components.forEachIndexed { i, c ->
                ComponentCard(c, v.components.getOrNull(i), search, { event("component", listOf(i, it)) },
                    { key, value -> form = f.withAt("components", i, js(key to value)) }, { event("removeComponent", i) },
                    onCreate = { text ->
                        FoodStash.parents += StashedFood(route, f.str("name").trim(), f, extraShown, i)
                        core.go("/foods/new?in=${FoodStash.parents.size}${if (text.isNotEmpty()) "&name=${Uri.encode(text)}" else ""}")
                    },
                    searchFocus = searchFocus.getOrPut(i) { FocusRequester() })
            }
            // The cursor goes to the new component's search box; its list is brought into view (FoodPicker).
            AddRow(tr("+ add component"), { newComponent = components.size; event("addComponent") })

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
                Field(tr("Per amount"), Modifier.weight(1f)) { TextBox(f.str("amount"), { set("amount", it) }, placeholder = "1", decimal = true) }
                Field("± Δ", Modifier.weight(0.8f)) { DeltaBox(f.str("amountDelta"), v.deltaPlaceholder, { set("amountDelta", it) }) }
                Field(tr("Unit"), Modifier.weight(1f)) { TextBox(f.str("unit"), { set("unit", it) }, placeholder = tr("portion"), capitalize = false) }
            }
            v.auto?.let { a ->
                if (a.problem != null) Muted(a.problem, size = 13.sp)
                else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    LinkButton(tr("Auto"), { event("auto") })
                    Muted(a.text ?: "", size = 13.sp)
                }
            }
            Column {
                Text(v.previewLabel, color = C.text, fontSize = 16.sp)
                MacroText(v.preview, 14.sp)
            }

            if (v.hasComponents) Muted(tr("Nutrients are inferred from the components."), size = 16.sp)
            else {
                H3(tr("Nutrients"))
                val nutrients = f["nutrients"]?.jsonObject ?: JsonObject(emptyMap())
                val requesters = remember { HashMap<String, FocusRequester>() }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (n in v.nutrients) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(buildAnnotatedString {
                            append(n.label)
                            withStyle(SpanStyle(color = C.muted, fontSize = 12.sp)) { append(" ${n.unit}") }
                        }, Modifier.weight(1f), color = C.text, fontSize = 14.sp)
                        val cur = nutrients[n.key] as? JsonObject ?: JsonObject(emptyMap())
                        fun setN(part: String, t: String) { form = f.with("nutrients", JsonObject(nutrients + (n.key to cur.with(part, t)))) }
                        TextBox(cur.str("text"), { setN("text", it) }, Modifier.width(96.dp),
                            placeholder = n.placeholder, decimal = true, focusRequester = requesters.getOrPut(n.key) { FocusRequester() },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 9.dp), textStyle = androidx.compose.ui.text.TextStyle(color = C.text, fontSize = 14.sp))
                        // Blank: from the digits. Typed: replaces them (the category's spread still adds on top).
                        DeltaBox(cur.str("delta"), n.deltaPlaceholder, { setN("delta", it) }, Modifier.width(80.dp), small = true)
                        if (n.core) Box(Modifier.size(34.dp)) else SmallIconButton(tr("Remove {name}", "name" to n.label), {
                            extraShown = extraShown - n.key
                            event("removeNutrient", n.key)
                        }) { Text("×", color = C.text, fontSize = 18.sp) }
                    }
                    if (v.adder.isNotEmpty()) NutrientAdder(v.adder) { key ->
                        extraShown = extraShown + key
                        focusNutrient = key
                    }
                }
                LaunchedEffect(focusNutrient, v.nutrients) {
                    val k = focusNutrient ?: return@LaunchedEffect
                    if (v.nutrients.any { it.key == k }) { runCatching { requesters[k]?.requestFocus() }; focusNutrient = null }
                }
                val options by produceState<List<SelectOption>>(emptyList()) {
                    value = runCatching { core.get(ListSerializer(SelectOption.serializer()), "categoryOptions") }.getOrDefault(emptyList())
                }
                Field(tr("Category (how much its values vary)")) { SelectBox(v.category, options, f.str("category"), { set("category", it) }) }
            }
            // Where it's usually made: its consumptions start with it (changed there per meal).
            if (v.spendOptions.isNotEmpty()) Field(tr("Spend category (default)")) {
                val sc = f.str("spendCategory")
                SelectBox(v.spendOptions.firstOrNull { it.value == sc }?.label ?: "", v.spendOptions, sc, { set("spendCategory", it) }, searchable = false)
            }

            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (v.canDelete) PillButton(tr("Delete"), {
                    ask = Asking(tr("Delete this food? Consumptions and recipes using it will show it as missing."), tr("Delete")) {
                        scope.launch { runCatching { core.call("deleteFood", JsonPrimitive(id)) }; core.back() }
                    }
                }, Modifier.weight(1f), bg = C.danger, fg = Color.White)
                PillButton(tr("Save"), { save() }, Modifier.weight(1f))
            }
        }
        if (printing && info) LabelSheet(core, id, log, infoAmount.first, infoAmount.second) { printing = false }
    }
    ask?.Show { ask = null }
}

/** FoodInfo.jsx: the nutrients for any amount (picked on top), the energy by macro, every amount with its error. */
@Composable
private fun FoodInfoTab(core: Core, id: String, nutrient: String?, onAmount: (String, String) -> Unit) {
    var per by remember(id) { mutableStateOf<String?>(null) }
    var unit by remember(id) { mutableStateOf<String?>(null) }
    val view by produceState<FoodInfoView?>(null, id, per, unit, nutrient) {
        value = runCatching { core.get(FoodInfoView.serializer(), "foodInfo", JsonPrimitive(id), app.shittracker.jsOf(per), app.shittracker.jsOf(unit), app.shittracker.jsOf(nutrient)) }.getOrNull() ?: value
    }
    val v = view ?: return
    if (v.missing) return
    LaunchedEffect(per ?: v.per, unit ?: v.unit) { onAmount(per ?: v.per, unit ?: v.unit) }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Muted(tr("per"), size = 16.sp)
        TextBox(per ?: v.per, { per = it }, Modifier.weight(0.45f), decimal = true)
        Box(Modifier.weight(1f)) { SelectBox(unit ?: v.unit, v.units.map { SelectOption(it, it) }, unit ?: v.unit, { unit = it }, searchable = false) }
    }
    v.energy?.let { H3(tr("Energy by macro")); EnergyChart(it) }
    H3(tr("Nutrients"))
    Muted(v.about, size = 13.sp)
    if (v.failed) Text(tr("Some of it can't be computed (missing food or unit conversion)."), color = C.warn, fontSize = 13.sp)
    v.table?.let { NutrientTable(it) }
    Gap(6.dp)
    H3(tr("Amounts"))
    InfoList(v.list, core::go)
}
