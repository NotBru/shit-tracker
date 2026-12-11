package app.shittracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.shittracker.BucketCard
import app.shittracker.BucketEditorView
import app.shittracker.BucketView
import app.shittracker.Core
import app.shittracker.DeleteReply
import app.shittracker.FoodLabel
import app.shittracker.HistoryLine
import app.shittracker.DataLock
import app.shittracker.MoneyAmount
import app.shittracker.MoneyHomeView
import app.shittracker.MoneySheets
import app.shittracker.MovePreview
import app.shittracker.PeopleView
import app.shittracker.PasswordSheetText
import app.shittracker.PersonIntro
import app.shittracker.SaveReply
import app.shittracker.SelectOption
import app.shittracker.bool
import app.shittracker.get
import app.shittracker.js
import app.shittracker.jsOf
import app.shittracker.str
import app.shittracker.with
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

// The money tracker, native: a port of app/src/screens/Money.jsx (data and saving: core.js moneyHome, moneySheets,
// bucketScreen, bucketEditor, moneyPeople, and their saves; money.js and moneyShare.js do the rest). The homescreen's
// buckets, the +/− and move sheets, a bucket's screen (what's whose, who owes whom, its history, its editor), and the
// people the user shares buckets with.

/** Shared buckets synced now and every 20 s while shown (core.js moneySync, as Money.jsx useSharedSync): its errors. */
@Composable
fun rememberMoneySync(core: Core?): String? {
    var errors by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(core) {
        if (core == null) return@LaunchedEffect
        while (true) {
            errors = try {
                (core.call("moneySync") as? JsonArray)?.mapNotNull { it.jsonPrimitive.contentOrNull }?.joinToString(" · ")?.ifEmpty { null }
            } catch (e: CancellationException) { throw e } catch (e: Exception) { e.message }
            delay(20_000)
        }
    }
    return errors
}

// --- The homescreen's buckets ---------------------------------------------------------------------------------------

/**
 * Money.jsx BucketList: the buckets, the last used first; + add bucket; people you share with; the password; the
 * archived, folded. The sheets `open` asks for ("bucket", "password") are drawn by the homescreen, outside its scroll.
 */
@Composable
fun MoneyHome(view: MoneyHomeView?, core: Core?, go: (String) -> Unit, open: (String) -> Unit) {
    var showArchived by rememberSaveable { mutableStateOf(false) }
    rememberMoneySync(core)
    if (view == null) return
    Column(Modifier.padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 136.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        for (b in view.buckets) BucketCardView(b) { go("/bucket/${b.id}") }
        AddRow(tr("+ add bucket"), { open("bucket") })
        LinkRow(tr("People you share with")) { go("/people") }
        LinkRow(view.password) { open("password") }
        if (view.archived.isNotEmpty()) {
            LinkRow("${if (showArchived) "▾" else "▸"} ${tr("Archived ({n})", "n" to view.archived.size)}") { showArchived = !showArchived }
            if (showArchived) for (b in view.archived) BucketCardView(b) { go("/bucket/${b.id}") }
        }
    }
}

// --- Money's password (moneyLock.js) -----------------------------------------------------------------------------

/**
 * Money.jsx LockBox: Money's password, before any of it shows. Given, core.js's views come again open (bridge.js);
 * `onOpened` for what was asked only once.
 */
@Composable
fun LockBox(core: Core, onOpened: () -> Unit = {}) {
    var password by remember { mutableStateOf("") }
    var wrong by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    fun submit() = scope.launch {
        val ok = runCatching { (core.call("moneyUnlock", JsonPrimitive(password)) as? JsonPrimitive)?.booleanOrNull }.getOrNull() == true
        if (ok) onOpened() else wrong = true
    }
    Box(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 48.dp), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 360.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(tr("Money is locked."), color = C.text, fontSize = 16.sp, textAlign = TextAlign.Center)
            TextBox(password, { password = it; wrong = false }, placeholder = tr("Password"), password = true, focusRequester = focus, onDone = { submit() })
            if (wrong) Text(tr("Wrong password."), color = C.warn, fontSize = 13.sp)
            PillButton(tr("Unlock"), { submit() }, Modifier.fillMaxWidth())
        }
    }
}

/** A screen of Money's own (a bucket, People) while it's locked: its password, under "Money". */
@Composable
private fun LockedScreen(core: Core, onOpened: () -> Unit = {}) =
    ScreenFrame(tr("Money"), onBack = core::back) { LockBox(core, onOpened) }

/** Money.jsx PasswordSheet: sets, changes or removes the password Money asks for (both boxes empty: removed). */
@Composable
fun PasswordSheet(core: Core, onClose: () -> Unit) {
    var text by remember { mutableStateOf<PasswordSheetText?>(null) }
    var password by remember { mutableStateOf("") }
    var again by remember { mutableStateOf("") }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { runCatching { core.get(PasswordSheetText.serializer(), "moneyPasswordSheet") }.onSuccess { text = it } }
    val t = text ?: return
    fun save() = scope.launch {
        val r = runCatching { core.get(SaveReply.serializer(), "setMoneyPassword", JsonPrimitive(password), JsonPrimitive(again)) }.getOrElse { SaveReply(alert = it.message) }
        if (r.alert != null) ask = Asking(r.alert) else onClose()
    }
    SheetOverlay(onClose) {
        SheetTitle(t.title)
        Muted(t.text, size = 13.sp)
        Field(tr("Password")) { TextBox(password, { password = it }, password = true) }
        Field(tr("Again")) { TextBox(again, { again = it }, password = true, onDone = { save() }) }
        SheetActions(tr("Save"), { save() }, onClose)
    }
    ask?.Show { ask = null }
}

/**
 * Home.jsx DataMenu's DataLockSheet: before Export or Import, the password of each user whose Money is locked (the
 * files hold everyone's money). All right: `onDone`.
 */
@Composable
fun DataLockSheet(core: Core, users: List<DataLock>, onDone: () -> Unit, onClose: () -> Unit) {
    var given by remember { mutableStateOf(mapOf<String, String>()) }
    var wrong by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun submit() = scope.launch {
        val bad = runCatching { (core.call("dataUnlock", js(*given.toList().toTypedArray())) as? JsonPrimitive)?.contentOrNull }
            .getOrElse { users.first().id }
        if (bad == null) onDone() else wrong = bad
    }
    SheetOverlay(onClose) {
        SheetTitle(tr("Money is locked."))
        Muted(tr("Export and Import have the money in them: its password first."), size = 13.sp)
        for (u in users) Field(u.label) {
            TextBox(given[u.id] ?: "", { given = given + (u.id to it); wrong = null }, password = true)
            if (wrong == u.id) Text(tr("Wrong password."), color = C.warn, fontSize = 13.sp)
        }
        SheetActions(tr("Unlock"), { submit() }, onClose)
    }
}

/** `.list li.link`: an accent line, centred. */
@Composable
private fun LinkRow(text: String, onClick: () -> Unit) =
    Text(text, Modifier.fillMaxWidth().clip(Pill).clickable(onClick = onClick).padding(vertical = 8.dp), color = C.accent,
        fontWeight = FontWeight.SemiBold, fontSize = 16.sp, textAlign = TextAlign.Center)

/** `.bucket-card`: its name (shared: a tag), its balances. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BucketCardView(b: BucketCard, onClick: () -> Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).clickable(onClick = onClick).padding(horizontal = 18.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(b.name, color = C.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            if (b.shared) Tag(tr("shared"))
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            for (a in b.balances) Text(amountText(a, 18), color = C.muted, fontSize = 15.sp)
        }
    }
}

/** "1,500 ARS": the amount bold (green above 0, red below), the currency muted. */
private fun amountText(a: MoneyAmount, size: Int) = buildAnnotatedString {
    withStyle(SpanStyle(color = signColor(a, C.text), fontWeight = FontWeight.Bold, fontSize = size.sp)) { append(a.amount) }
    append(" ${a.currency}")
}

/** Money.jsx signClass's colour: green above 0, red below, else `plain`. */
private fun signColor(a: MoneyAmount, plain: androidx.compose.ui.graphics.Color) = when { a.pos -> C.kcal; a.neg -> C.prot; else -> plain }

// --- +/− and move ------------------------------------------------------------------------------------------------

private fun JsonObject.list(key: String): List<String> = (this[key] as? JsonArray)?.mapNotNull { it.jsonPrimitive.contentOrNull } ?: emptyList()
private fun JsonObject.obj(key: String): JsonObject? = this[key] as? JsonObject

/** A currency box: free codes, upper case (Money.jsx CurrencyInput). */
@Composable
private fun CurrencyBox(value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier) =
    TextBox(value, { onChange(it.uppercase()) }, modifier.width(96.dp), placeholder = "ARS")

private fun bucketOptions(s: MoneySheets) = s.buckets.map { SelectOption(it.id, it.name) }

/** Money.jsx NoBuckets: + / − and moves need buckets first. */
@Composable
private fun NoBuckets(onClose: () -> Unit) = Ask(tr("Add a bucket first: + add bucket, on the homescreen."), onClose)

/** Money.jsx EntrySheet: money in or out of a bucket (`startSign`: the side it opens on); out, maybe a food bought. */
@Composable
fun EntrySheet(core: Core, bucketId: String?, startSign: Int = -1, onClose: () -> Unit) {
    var sheets by remember { mutableStateOf<MoneySheets?>(null) }
    var form by remember { mutableStateOf<JsonObject?>(null) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    // The picked food, so its name shows in the box: taken from the last search's hits as it's picked (the pick ends
    // the search, so no later search would bring it).
    var picked by remember { mutableStateOf<FoodLabel?>(null) }
    var lastHits by remember { mutableStateOf<List<FoodLabel>>(emptyList()) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        runCatching { core.get(MoneySheets.serializer(), "moneySheets", jsOf(bucketId)) }.onSuccess { sheets = it; form = it.entry.with("sign", startSign) }
    }
    val s = sheets ?: return
    val f = form ?: return
    if (s.buckets.isEmpty()) return NoBuckets(onClose)
    fun set(vararg p: Pair<String, Any?>) { form = p.fold(form!!) { o, (k, v) -> o.with(k, v) } }
    val sign = (f["sign"] as? JsonPrimitive)?.contentOrNull?.toIntOrNull() ?: -1
    val bucket = s.buckets.firstOrNull { it.id == f.str("bucketId") }
    val product = f.obj("product")
    fun save() = scope.launch {
        val r = runCatching { core.get(SaveReply.serializer(), "saveMoneyEntry", form!!) }.getOrElse { SaveReply(alert = it.message) }
        if (r.alert != null) ask = Asking(r.alert) else onClose()
    }
    SheetOverlay(onClose) {
        SheetTitle(if (sign > 0) tr("Money in") else tr("Money out"))
        Segmented(listOf("+ ${tr("in")}", "− ${tr("out")}"), if (sign > 0) 0 else 1, { set("sign" to if (it == 0) 1 else -1) })
        Field(tr("Bucket")) {
            SelectBox(bucket?.name ?: "", bucketOptions(s), f.str("bucketId"), { id ->
                val b = s.buckets.firstOrNull { it.id == id }
                val cur = f.str("currency")
                set("bucketId" to id, "currency" to if (b != null && b.currencies.isNotEmpty() && cur !in b.currencies) b.currencies[0] else cur)
            }, searchable = s.buckets.size > 8)
        }
        Field(tr("Amount")) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                TextBox(f.str("amount"), { set("amount" to it) }, Modifier.weight(1f), decimal = true)
                CurrencyBox(f.str("currency"), { set("currency" to it) })
            }
        }
        Field(tr("Date and time")) { DateTimeBox(f.str("datetime")) { set("datetime" to it) } }
        Field(tr("Note")) { TextBox(f.str("note"), { set("note" to it) }, placeholder = tr("What for…")) }
        if (sign > 0 && bucket?.several == true) PooledSwitch(f.bool("pooled")) { set("pooled" to it) }
        if (sign < 0) Field(tr("Food bought (optional)")) {
            FoodPicker(picked, { q ->
                core.get(ListSerializer(FoodLabel.serializer()), "foodSearch", JsonPrimitive(q), js()).also { lastHits = it }
            }, { id ->
                picked = lastHits.firstOrNull { it.id == id }
                set("product" to JsonObject((product ?: js("amount" to "", "unit" to "g")) + ("itemId" to JsonPrimitive(id)) +
                    ("label" to JsonPrimitive(picked?.label ?: ""))))
            })
            if (product != null) Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                TextBox(product.str("amount"), { set("product" to product.with("amount", it)) }, Modifier.weight(1f), placeholder = tr("quantity"), decimal = true)
                TextBox(product.str("unit"), { set("product" to product.with("unit", it)) }, Modifier.width(72.dp), placeholder = tr("unit"), capitalize = false)
                PillButton(tr("Unlink"), { set("product" to null); picked = null }, bg = C.panel, fg = C.text, padding = PaddingValues(horizontal = 14.dp, vertical = 12.dp))
            }
        }
        SheetActions(tr("Save"), { save() }, onClose)
    }
    // A food unlinked or changed elsewhere: its name no longer the picked one's.
    LaunchedEffect(product?.str("itemId")) {
        val id = product?.str("itemId") ?: return@LaunchedEffect
        if (picked?.id != id) picked = null
    }
    ask?.Show { ask = null }
}

/** Money put into a bucket of several people: still the putter's, or given to the bucket (everyone's alike). */
@Composable
private fun PooledSwitch(on: Boolean, onChange: (Boolean) -> Unit) =
    SwitchRow(tr("Give it to the bucket"), tr("everyone’s alike, not yours"), on, onChange = onChange)

/** Money.jsx TransferSheet: moving money between buckets, maybe changing currency (both amounts, or one and a price). */
@Composable
fun MoveSheet(core: Core, onClose: () -> Unit) {
    var sheets by remember { mutableStateOf<MoneySheets?>(null) }
    var form by remember { mutableStateOf<JsonObject?>(null) }
    var preview by remember { mutableStateOf<MovePreview?>(null) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        runCatching { core.get(MoneySheets.serializer(), "moneySheets") }.onSuccess { sheets = it; form = it.move }
    }
    LaunchedEffect(form) { form?.let { f -> runCatching { core.get(MovePreview.serializer(), "movePreview", f) }.onSuccess { preview = it } } }
    val s = sheets ?: return
    val f = form ?: return
    if (s.buckets.size < 2) return NoBuckets(onClose)
    fun set(vararg p: Pair<String, Any?>) { form = p.fold(form!!) { o, (k, v) -> o.with(k, v) } }
    val pv = preview
    fun save() = scope.launch {
        val r = runCatching { core.get(SaveReply.serializer(), "saveMove", form!!) }.getOrElse { SaveReply(alert = it.message) }
        if (r.alert != null) ask = Asking(r.alert) else onClose()
    }
    val name = { id: String -> s.buckets.firstOrNull { it.id == id }?.name ?: "" }
    SheetOverlay(onClose) {
        SheetTitle(tr("Move money"))
        Field(tr("From")) {
            SelectBox(name(f.str("from")), bucketOptions(s), f.str("from"), { set("from" to it) }, searchable = s.buckets.size > 8)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                TextBox(f.str("outAmount"), { set("outAmount" to it) }, Modifier.weight(1f), decimal = true)
                CurrencyBox(f.str("outCurrency"), { c -> if (f.str("inCurrency") == f.str("outCurrency")) set("outCurrency" to c, "inCurrency" to c) else set("outCurrency" to c) })
            }
        }
        Field(tr("To")) {
            SelectBox(name(f.str("to")), bucketOptions(s), f.str("to"), { set("to" to it) }, searchable = s.buckets.size > 8)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                if (pv?.exchange == true && f.str("mode") == "amount") TextBox(f.str("inAmount"), { set("inAmount" to it) }, Modifier.weight(1f), decimal = true)
                else Text(pv?.received ?: "–", Modifier.weight(1f).padding(horizontal = 16.dp, vertical = 12.dp), color = C.text, fontSize = 16.sp)
                CurrencyBox(f.str("inCurrency"), { set("inCurrency" to it) })
            }
        }
        if (pv?.exchange == true) {
            Segmented(listOf(tr("Price"), tr("Both amounts")), if (f.str("mode") == "amount") 1 else 0, { set("mode" to if (it == 1) "amount" else "price") })
            if (f.str("mode") != "amount") Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("1 ${pv.unitOf} =", color = C.text, fontSize = 16.sp)
                TextBox(f.str("price"), { set("price" to it) }, Modifier.weight(1f), decimal = true)
                Text(pv.otherOf, color = C.text, fontSize = 16.sp)
                RoundIconButton(tr("Swap the price"), {
                    scope.launch { runCatching { core.call("moveSwap", form!!) as JsonObject }.onSuccess { form = it } }
                }) { Text("⇄", color = C.text, fontSize = 18.sp) }
            }
        }
        Field(tr("Date and time")) { DateTimeBox(f.str("datetime")) { set("datetime" to it) } }
        Field(tr("Note")) { TextBox(f.str("note"), { set("note" to it) }) }
        if (s.buckets.firstOrNull { it.id == f.str("to") }?.several == true) PooledSwitch(f.bool("pooled")) { set("pooled" to it) }
        SheetActions(tr("Save"), { save() }, onClose)
    }
    ask?.Show { ask = null }
}

// --- A bucket's screen --------------------------------------------------------------------------------------------

private val editIcon = svgPath("M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4")

/** Money.jsx Bucket: balances, what's whose, who owes whom, its history; ✎ its editor. */
@Composable
fun BucketScreen(view: BucketView?, core: Core) {
    var editing by remember { mutableStateOf(false) }
    var sheet by remember { mutableStateOf<String?>(null) } // "in" | "out" | "gift"
    var settling by rememberSaveable { mutableStateOf(false) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    val syncError = rememberMoneySync(if (view?.shared == true) core else null)
    if (view?.locked == true) return LockedScreen(core)
    if (view?.missing != null) {
        ScreenFrame(tr("Bucket"), onBack = core::back) { Muted(view.missing) }
        return
    }
    Box(Modifier.fillMaxSize()) {
        ScreenFrame(view?.title ?: "", view?.subtitle?.ifEmpty { null }, onBack = core::back, right = {
            if (view != null) RoundIconButton(tr("Edit bucket"), { editing = true }) { EditIcon() }
        }) {
            if (view == null) return@ScreenFrame
            Column(Modifier.fillMaxWidth().padding(bottom = 4.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                for (b in view.balances) Text(amountText(b, 28), color = C.muted, fontSize = 18.sp)
                if (view.people.isNotEmpty()) PeopleLine(view)
                view.waiting?.let { Muted(it, size = 13.sp) }
                view.asks?.let { Text(it, color = C.warn, fontSize = 13.sp, textAlign = TextAlign.Center) }
                syncError?.let { Text(tr("Sync failed: {error}", "error" to it), color = C.warn, fontSize = 13.sp, textAlign = TextAlign.Center) }
            }
            if (view.several) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PillButton(tr("Who owes whom"), { settling = !settling }, Modifier.weight(1f), bg = if (settling) C.accent else C.panel,
                        fg = if (settling) C.onAccent else C.text, padding = PaddingValues(vertical = 12.dp), fontSize = 15.sp)
                    PillButton(tr("Give to the bucket"), { sheet = "gift" }, Modifier.weight(1f), bg = C.panel, fg = C.text, padding = PaddingValues(vertical = 12.dp), fontSize = 15.sp)
                }
                if (settling || view.pending.isNotEmpty()) Settle(view, settling, core) { ask = it }
            }
            // In at the left, out at the right: each opens the sheet on its side.
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AddRow("+ ${tr("in")}", { sheet = "in" }, Modifier.weight(1f))
                AddRow("− ${tr("out")}", { sheet = "out" }, Modifier.weight(1f))
            }
            for (e in view.history) HistoryRow(e) {
                ask = Asking(tr("Cancel this entry?"), tr("Cancel this entry")) { scope.launch { runCatching { core.call("bucketCancel", JsonPrimitive(e.id)) } } }
            }
            if (view.history.isEmpty()) Muted(tr("Nothing in or out yet."))
        }
        if (view != null) {
            if (editing) BucketEditorSheet(core, view.id, { editing = false }) { editing = false; core.replace("/") }
            when (sheet) {
                "in", "out" -> EntrySheet(core, view.id, if (sheet == "in") 1 else -1) { sheet = null }
                "gift" -> GiftSheet(core, view) { sheet = null }
            }
        }
    }
    ask?.Show { ask = null }
}

@Composable
private fun EditIcon() = androidx.compose.foundation.Canvas(Modifier.size(18.dp)) {
    scale(size.width / 24f, size.height / 24f, pivot = androidx.compose.ui.geometry.Offset.Zero) {
        drawPath(editIcon, C.text, style = Stroke(width = 2.2f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/** `.bucket-people`: each person and what's theirs in it. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PeopleLine(view: BucketView) {
    FlowRow(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        for (p in view.people) Text(buildAnnotatedString {
            withStyle(SpanStyle(color = C.text, fontWeight = FontWeight.SemiBold)) { append(p.name) }
            append(" ")
            if (p.amounts.isEmpty()) append("0")
            p.amounts.forEachIndexed { i, a ->
                if (i > 0) append(", ")
                withStyle(SpanStyle(color = signColor(a, C.muted))) { append("${a.amount} ${a.currency}") }
            }
        }, color = C.muted, fontSize = 13.sp)
    }
}

/** Money.jsx Settle: the payments that would even it up (the user's: "I paid it"), and those waiting for a confirmation. */
@Composable
private fun Settle(view: BucketView, settling: Boolean, core: Core, onAsk: (Asking) -> Unit) {
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxWidth().border(2.dp, C.panel, RoundedCornerShape(16.dp)).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (settling) for (p in view.settle) SettleLine(p.text, p.amount, null) {
            if (p.mine) PillButton(tr("I paid it"), {
                onAsk(Asking(p.question, tr("I paid it"), danger = false) {
                    scope.launch { runCatching { core.call("bucketPay", JsonPrimitive(view.id), p.pay) } }
                })
            }, bg = C.panel, fg = C.text, padding = PaddingValues(horizontal = 14.dp, vertical = 10.dp), fontSize = 14.sp)
        }
        if (settling) view.even?.let { Muted(it, size = 13.sp) }
        for (p in view.pending) SettleLine(p.text, p.amount, p.waiting) {
            if (p.canConfirm) PillButton(tr("Confirm"), { scope.launch { runCatching { core.call("bucketConfirm", JsonPrimitive(p.id)) } } },
                padding = PaddingValues(horizontal = 14.dp, vertical = 10.dp), fontSize = 14.sp)
        }
    }
}

@Composable
private fun SettleLine(text: String, amount: String, note: String?, button: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(buildAnnotatedString {
            append("$text ")
            withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(amount) }
            if (note != null) withStyle(SpanStyle(color = C.muted, fontSize = 12.sp)) { append(" · $note") }
        }, Modifier.weight(1f), color = C.text, fontSize = 15.sp)
        button()
    }
}

/** `.money-entry`: the delta, what it was, its price per unit; when and who; ✕ cancels it. Cancelled: struck through. */
@Composable
private fun HistoryRow(e: HistoryLine, onCancel: () -> Unit) {
    val struck = if (e.cancelled) TextDecoration.LineThrough else null
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.panel).padding(start = 16.dp, end = 10.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(e.delta.text, Modifier.alpha(if (e.cancelled) 0.6f else 1f), fontWeight = FontWeight.SemiBold, fontSize = 15.sp, textDecoration = struck, maxLines = 1,
                    color = when (e.delta.cls) { "pos" -> C.kcal; "neg" -> C.prot; else -> C.text })
                Text(buildAnnotatedString {
                    append(e.what)
                    if (e.price != null) withStyle(SpanStyle(color = C.muted, fontSize = 12.sp)) { append(" · ${e.price}") }
                }, Modifier.weight(1f).alpha(if (e.cancelled) 0.6f else 1f), color = if (e.cancelling) C.muted else C.text, fontSize = 14.sp,
                    fontStyle = if (e.cancelling) FontStyle.Italic else null, textDecoration = struck)
            }
            Muted(e.meta, size = 12.sp)
        }
        if (e.canCancel) ListIconButton(tr("Cancel this entry"), onCancel) { Text("✕", color = C.muted, fontSize = 16.sp) }
    }
}

/** Money.jsx GiftSheet: some of the user's in the bucket becomes everyone's alike. */
@Composable
private fun GiftSheet(core: Core, view: BucketView, onClose: () -> Unit) {
    var amount by remember { mutableStateOf("") }
    var currency by remember { mutableStateOf(view.currencies.firstOrNull() ?: "") }
    var note by remember { mutableStateOf("") }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    fun save() = scope.launch {
        val r = runCatching { core.get(SaveReply.serializer(), "bucketGift", JsonPrimitive(view.id), js("amount" to amount, "currency" to currency, "note" to note)) }
            .getOrElse { SaveReply(alert = it.message) }
        if (r.alert != null) ask = Asking(r.alert) else onClose()
    }
    SheetOverlay(onClose) {
        SheetTitle(tr("Give to the bucket"))
        Muted(tr("Some of what’s yours in it becomes everyone’s alike."), size = 13.sp)
        Field(tr("Amount")) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                TextBox(amount, { amount = it }, Modifier.weight(1f), decimal = true)
                CurrencyBox(currency, { currency = it })
            }
        }
        Field(tr("Note")) { TextBox(note, { note = it }) }
        SheetActions(tr("Save"), { save() }, onClose)
    }
    ask?.Show { ask = null }
}

/**
 * Money.jsx BucketEditor (`id` null: a new bucket): name, currencies, owners, whom of the user's people it's shared
 * with (nobody leaves once in); archive; delete (shared: ask to; it goes once everyone has). `onGone`: it was deleted.
 */
@Composable
fun BucketEditorSheet(core: Core, id: String?, onClose: () -> Unit, onGone: () -> Unit) {
    var view by remember(id) { mutableStateOf<BucketEditorView?>(null) }
    var form by remember(id) { mutableStateOf<JsonObject?>(null) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    var saving by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(id) {
        runCatching { core.get(BucketEditorView.serializer(), "bucketEditor", jsOf(id)) }.onSuccess { view = it; form = it.form }
    }
    val v = view ?: return
    val f = form ?: return
    fun toggle(key: String, value: String) {
        val cur = f.list(key)
        form = f.with(key, if (value in cur) cur - value else cur + value)
    }
    fun save() = scope.launch {
        saving = true
        val r = runCatching { core.get(SaveReply.serializer(), "saveBucketForm", jsOf(id), form!!) }.getOrElse { SaveReply(alert = it.message) }
        saving = false
        if (r.alert != null) ask = Asking(r.alert) else onClose()
    }
    SheetOverlay(onClose) {
        SheetTitle(v.title)
        Field(tr("Name")) { TextBox(f.str("name"), { form = f.with("name", it) }, placeholder = tr("Wallet, savings, with Ana…")) }
        Field(tr("Currencies")) { TextBox(f.str("currencies"), { form = f.with("currencies", it.uppercase()) }, placeholder = "ARS, USD") }
        if (v.users.isNotEmpty()) Field(tr("Owners")) {
            SwitchPanel { for (u in v.users) SwitchItem(u.name, null, u.id in f.list("owners")) { toggle("owners", u.id) } }
        }
        Field(tr("Shared with")) {
            if (v.people.isNotEmpty() || v.others.isNotEmpty()) SwitchPanel {
                for (p in v.people) SwitchItem(p.name, null, p.locked || p.key in f.list("sharedWith"), enabled = !p.locked) { toggle("sharedWith", p.key) }
                for (o in v.others) SwitchItem(o, null, true, enabled = false) {}
            }
            Muted(v.note, size = 13.sp)
            Text(tr("People you share with"), Modifier.clickable { onClose(); core.go("/people") }, color = C.accent, fontSize = 13.sp,
                textDecoration = TextDecoration.Underline)
        }
        if (!v.isNew) Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PillButton(if (v.archived) tr("Unarchive") else tr("Archive"), {
                scope.launch { runCatching { core.call("bucketArchive", JsonPrimitive(id), JsonPrimitive(!v.archived)) }; onClose() }
            }, Modifier.weight(1f), bg = C.panel, fg = C.text, padding = PaddingValues(vertical = 12.dp))
            PillButton(v.deleteLabel, {
                ask = Asking(v.deleteQuestion ?: v.deleteLabel, v.deleteLabel, danger = true) {
                    scope.launch {
                        val r = runCatching { core.get(DeleteReply.serializer(), "bucketDelete", JsonPrimitive(id)) }.getOrNull()
                        if (r?.gone == true) onGone() else onClose()
                    }
                }
            }, Modifier.weight(1f), enabled = !v.asked, bg = C.danger, fg = Color.White, padding = PaddingValues(vertical = 12.dp))
        }
        SheetActions(tr("Save"), { save() }, onClose, enabled = !saving)
    }
    ask?.Show { ask = null }
}

// --- People ---------------------------------------------------------------------------------------------------------

/** Money.jsx People: whom the user shares buckets with, adding someone by their link, and the user's own link and QR. */
@Composable
fun PeopleScreen(view: PeopleView?, core: Core) {
    var link by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    rememberMoneySync(if (view?.list?.isNotEmpty() == true) core else null)
    if (view?.locked == true) return LockedScreen(core)
    ScreenFrame(tr("People you share with"), view?.user, onBack = core::back) {
        if (view == null) return@ScreenFrame
        for (p in view.list) ListCard(null, onDelete = {
            ask = Asking(p.question, tr("Remove {name}", "name" to p.name), danger = true) { scope.launch { runCatching { core.call("dropPerson", JsonPrimitive(p.id)) } } }
        }, deleteLabel = tr("Remove {name}", "name" to p.name)) {
            Text(p.name, color = C.text, fontSize = 16.sp)
            Muted(p.short, size = 13.sp)
        }
        if (view.list.isEmpty()) Muted(tr("Nobody yet. Add someone by their link, and give them yours."))
        Gap(8.dp)
        Field(tr("Add someone: their link or key")) {
            TextBox(link, { link = it }, placeholder = "https://…#/person?key=…", capitalize = false, plain = true)
            TextBox(name, { name = it }, placeholder = tr("Their name (as you call them)"))
            PillButton(tr("Add"), {
                scope.launch {
                    val r = runCatching { core.get(SaveReply.serializer(), "addPersonFrom", JsonPrimitive(link), JsonPrimitive(name)) }.getOrElse { SaveReply(alert = it.message) }
                    if (r.alert != null) ask = Asking(r.alert) else { link = ""; name = "" }
                }
            }, Modifier.fillMaxWidth())
        }
        Gap(8.dp)
        Field(tr("Your link")) {
            view.noBackup?.let { Text(it, color = C.warn, fontSize = 13.sp) }
            view.mine?.let { mine ->
                Muted(tr("Whoever adds you with it can share buckets with you, and you see them once you’ve added them too."), size = 13.sp)
                Qr(mine.qr, Modifier.align(Alignment.CenterHorizontally).padding(vertical = 6.dp))
                Text(mine.link, Modifier.fillMaxWidth().clip(Pill).background(C.panel).padding(horizontal = 16.dp, vertical = 12.dp), color = C.text, fontSize = 13.sp, maxLines = 1)
                PillButton(tr("Copy the link"), { clipboard.setText(AnnotatedString(mine.link)) }, Modifier.fillMaxWidth(), bg = C.panel, fg = C.text)
            }
        }
    }
    ask?.Show { ask = null }
}

/** Money.jsx PersonLink (`/person?key=…&name=…`, someone's link opened here): adding them to the user's people. */
@Composable
fun PersonScreen(core: Core, key: String, given: String) {
    var intro by remember { mutableStateOf<PersonIntro?>(null) }
    var name by remember { mutableStateOf(given) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    var asked by remember { mutableStateOf(0) } // asked again once Money is opened
    LaunchedEffect(asked) { runCatching { core.get(PersonIntro.serializer(), "personIntro") }.onSuccess { intro = it } }
    if (intro?.locked == true) return LockedScreen(core) { asked++ }
    ScreenFrame(tr("Add someone"), onBack = core::back) {
        intro?.let { Text(it.text, color = C.text, fontSize = 16.sp) }
        Field(tr("Their name (as you call them)")) { TextBox(name, { name = it }) }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PillButton(tr("Cancel"), { core.replace("/people") }, Modifier.weight(1f), bg = C.panel, fg = C.text)
            PillButton(tr("Add"), {
                scope.launch {
                    val r = runCatching { core.get(SaveReply.serializer(), "addPersonFrom", JsonPrimitive(key), JsonPrimitive(name)) }.getOrElse { SaveReply(alert = it.message) }
                    if (r.alert != null) ask = Asking(r.alert) else core.replace("/people")
                }
            }, Modifier.weight(1f))
        }
    }
    ask?.Show { ask = null }
}
