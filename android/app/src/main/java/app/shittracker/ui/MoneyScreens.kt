package app.shittracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.drawText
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
import app.shittracker.BudgetCardView
import app.shittracker.MoneyViewEditor
import app.shittracker.RunwayView
import app.shittracker.SpendingView
import app.shittracker.BudgetChartView
import app.shittracker.BudgetEditorView
import app.shittracker.CategoryItems
import app.shittracker.CategoryReply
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
 * Money.jsx BucketList: the eye for every amount; the budgets (past ones folded), + add budget; the buckets, folded
 * (kept so until Money is left), the most used this week first, each behind its eye; + add bucket; the archived,
 * folded; people you share with; the password. The sheets `open` asks for ("bucket", "password", "budget[:id]") are
 * drawn by the homescreen, outside its scroll.
 */
@Composable
fun MoneyHome(view: MoneyHomeView?, core: Core?, go: (String) -> Unit, open: (String) -> Unit) {
    var showArchived by rememberSaveable { mutableStateOf(false) }
    var showPast by rememberSaveable { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    rememberMoneySync(core)
    if (view == null) return
    fun call(name: String, vararg args: kotlinx.serialization.json.JsonElement) { core?.let { c -> scope.launch { runCatching { c.call(name, *args) } } } }
    Column(Modifier.padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 136.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) { EyeButton(view.allShown, view.eyeAll) { call("moneyEyeAll") } }
        view.spending?.let { SpendingCard(it, { p -> call("moneyPeriod", JsonPrimitive(p)) }, { call("moneyEyeSpending") }) { open("view") } }
        view.runway?.let { RunwayCard(it) { open("view") } }
        for (b in view.budgets) BudgetCard(b) { open("budget:${b.id}") }
        if (showPast) for (b in view.past) BudgetCard(b) { open("budget:${b.id}") }
        AddRow(tr("+ add budget"), { open("budget") })
        if (view.past.isNotEmpty()) LinkRow("${if (showPast) "▾" else "▸"} ${view.pastTitle}") { showPast = !showPast }
        LinkRow("${if (view.bucketsOpen) "▾" else "▸"} ${view.bucketsTitle}") { call("moneyBucketsFold") }
        if (view.bucketsOpen) {
            for (b in view.buckets) BucketCardView(b, { go("/bucket/${b.id}") }) { call("moneyEyeBucket", JsonPrimitive(b.id)) }
            AddRow(tr("+ add bucket"), { open("bucket") })
            if (view.archived.isNotEmpty()) {
                LinkRow("${if (showArchived) "▾" else "▸"} ${tr("Archived ({n})", "n" to view.archived.size)}") { showArchived = !showArchived }
                if (showArchived) for (b in view.archived) BucketCardView(b, { go("/bucket/${b.id}") }) { call("moneyEyeBucket", JsonPrimitive(b.id)) }
            }
        }
        LinkRow(tr("People you share with")) { go("/people") }
        LinkRow(view.password) { open("password") }
    }
}

// --- Spending and runway (money.js spendingByCategory, runway; core.js spendingCard, runwayCard) --------------------

/** Money.jsx CategoriesCard: the period's dropdown, the total, a line and bar per category (tapped: its entries); a currency without a rate, tapping to the rates. */
@Composable
private fun SpendingCard(v: SpendingView, onPeriod: (String) -> Unit, onEye: () -> Unit, onRates: () -> Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).padding(horizontal = 18.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(v.title, Modifier.weight(1f), color = C.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            Box(Modifier.width(170.dp)) { SelectBox(v.periodLabel, v.periods, v.period, onPeriod, searchable = false) }
            Spacer(Modifier.width(8.dp))
            EyeButton(v.shown, v.eye, bg = C.bg, color = C.muted, onClick = onEye)
        }
        Text(amountText(v.total, 22), color = C.muted, fontSize = 15.sp)
        var open by remember { mutableStateOf<String?>(null) } // the category whose entries show
        for (r in v.rows) Column(Modifier.clickable { open = if (open == r.name) null else r.name }, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            val opened = open == r.name
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(buildAnnotatedString {
                    append(if (opened) "▾ " else "▸ ")
                    append(r.name)
                    withStyle(SpanStyle(color = C.muted, fontSize = 12.sp)) { append(" · ${r.n}") }
                }, Modifier.weight(1f), color = C.text, fontSize = 15.sp)
                Text(buildAnnotatedString {
                    append(r.amount)
                    withStyle(SpanStyle(color = C.muted, fontSize = 12.sp)) { append(" ${r.share}") }
                }, color = C.text, fontSize = 15.sp)
            }
            Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(C.bg)) {
                Box(Modifier.fillMaxWidth(r.bar.toFloat().coerceIn(0f, 1f)).height(6.dp).clip(RoundedCornerShape(3.dp)).background(C.accent))
            }
            // Open: what was spent on, entry by entry (its what, else its note, muted).
            if (opened) Column(Modifier.padding(start = 16.dp, top = 2.dp, bottom = 4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                for (e in r.entries) Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
                    Text(e.`when`, color = C.muted, fontSize = 14.sp)
                    Text(e.what ?: e.note, Modifier.weight(1f), color = if (e.what != null) C.text else C.muted, fontSize = 14.sp)
                    Text(e.amount, color = C.text, fontSize = 14.sp)
                }
            }
        }
        v.empty?.let { Muted(it, size = 13.sp) }
        v.missing?.let { Text(it, Modifier.clickable(onClick = onRates), color = C.warn, fontSize = 13.sp) }
    }
}

/** Money.jsx RunwayCard: until when, how many days, the sums behind it; tapped, the currency and rates. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RunwayCard(v: RunwayView, onClick: () -> Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).clickable(onClick = onClick).padding(horizontal = 18.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(v.title, color = C.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            v.until?.let { Text(it, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold) }
            v.days?.let { Tag(it) }
            v.none?.let { Muted(it) }
        }
        Muted(v.line, size = 13.sp)
        v.missing?.let { Text(it, color = C.warn, fontSize = 13.sp) }
    }
}

/** Money.jsx ViewEditor: the currency spending and the runway are counted in; each other currency's rate (blank: the recorded one). */
@Composable
fun MoneyViewSheet(core: Core, onClose: () -> Unit) {
    var view by remember { mutableStateOf<MoneyViewEditor?>(null) }
    var currency by remember { mutableStateOf("") }
    var rates by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        runCatching { core.get(MoneyViewEditor.serializer(), "moneyViewEditor") }.onSuccess { v ->
            view = v; currency = v.currency; rates = v.rates.associate { it.currency to it.value }
        }
    }
    val v = view ?: return
    fun save() = scope.launch {
        val form = js("currency" to currency, "rates" to JsonObject(rates.mapValues { JsonPrimitive(it.value) }))
        val r = runCatching { core.get(SaveReply.serializer(), "saveMoneyView", form) }.getOrElse { SaveReply(alert = it.message) }
        if (r.alert != null) ask = Asking(r.alert) else onClose()
    }
    SheetOverlay(onClose) {
        SheetTitle(v.title)
        Muted(v.text, size = 13.sp)
        Field(tr("Count in")) { CurrencyBox(currency, { currency = it }) }
        for (r in v.rates.filter { it.currency != currency }) Field("1 ${r.currency} =") {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                TextBox(rates[r.currency] ?: "", { rates = rates + (r.currency to it) }, Modifier.weight(1f), placeholder = r.placeholder, decimal = true)
                Muted(v.currency)
            }
        }
        SheetActions(tr("Save"), { save() }, onClose)
    }
    ask?.Show { ask = null }
}

// --- Eyes (moneyLock.js): every amount hidden until one shows it ------------------------------------------------

private val eyeOutline = svgPath("M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z")

/** Money.jsx EyeIcon: open, or struck through (amounts hidden). */
@Composable
private fun EyeIcon(open: Boolean, color: Color) = androidx.compose.foundation.Canvas(Modifier.size(20.dp)) {
    scale(size.width / 24f, size.height / 24f, pivot = Offset.Zero) {
        val stroke = Stroke(width = 1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawPath(eyeOutline, color, style = stroke)
        drawCircle(color, 3f, Offset(12f, 12f), style = stroke)
        if (!open) drawLine(color, Offset(4f, 4f), Offset(20f, 20f), 1.8f, cap = StrokeCap.Round)
    }
}

/** Money.jsx EyeButton: a round button (`bg`) with the eye; `label` says what it shows or hides. */
@Composable
private fun EyeButton(shown: Boolean, label: String, bg: Color = C.panel, color: Color = C.text, onClick: () -> Unit) {
    Box(Modifier.size(40.dp).clip(androidx.compose.foundation.shape.CircleShape).background(bg)
        .clickable(role = androidx.compose.ui.semantics.Role.Button, onClick = onClick)
        .semantics { contentDescription = label }, contentAlignment = Alignment.Center) { EyeIcon(shown, color) }
}

// --- Budgets (money.js budgetStatus; core.js budgetCard) -----------------------------------------------------------

/** Money.jsx BudgetCard: what's left, default alive or dead with the pace's numbers, the chart; tapped, its editor. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BudgetCard(b: BudgetCardView, onClick: () -> Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).clickable(onClick = onClick).padding(horizontal = 18.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(b.title, color = C.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            Text(b.span, color = C.muted, fontSize = 15.sp)
            b.tag?.let { Tag(it) }
        }
        Text(buildAnnotatedString {
            append(amountText(b.left, 22))
            append(b.leftNote)
        }, color = C.muted, fontSize = 15.sp)
        b.status?.let { st ->
            Text(buildAnnotatedString {
                withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = if (b.alive) C.kcal else C.prot)) { append(st) }
                withStyle(SpanStyle(color = C.muted, fontSize = 13.sp)) { append(b.statusNote) }
            }, fontSize = 15.sp)
        }
        BudgetChart(b.chart, b.alive)
    }
}

/** Money.jsx BudgetChart: spent so far as steps (its area faint), the limit, the even pace, the pace's projection, now. */
@Composable
private fun BudgetChart(ch: BudgetChartView, alive: Boolean) {
    val measurer = androidx.compose.ui.text.rememberTextMeasurer()
    val tick = androidx.compose.ui.text.TextStyle(color = C.muted, fontSize = 10.sp)
    val text = C.text; val muted = C.muted; val pace = if (alive) C.kcal else C.prot
    androidx.compose.foundation.Canvas(Modifier.fillMaxWidth().height(130.dp)) {
        val l = 40.dp.toPx(); val r = 8.dp.toPx(); val top = 8.dp.toPx(); val bot = 18.dp.toPx()
        val w = size.width - l - r; val h = size.height - top - bot
        fun x(v: Double) = (l + v * w).toFloat()
        fun y(v: Double) = (top + (1 - v) * h).toFloat()
        val px = 1.dp.toPx()
        drawLine(C.line, Offset(l, y(0.0)), Offset(size.width - r, y(0.0)), px)
        drawLine(muted, Offset(l, y(ch.limit)), Offset(size.width - r, y(ch.limit)), 1.2f * px)
        for (k in ch.ticks) {
            val m = measurer.measure(k.text, tick)
            drawText(m, topLeft = Offset(l - 4.dp.toPx() - m.size.width, y(k.y) - m.size.height / 2f))
        }
        drawLine(muted, Offset(x(0.0), y(0.0)), Offset(x(1.0), y(ch.limit)), px,
            pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(2 * px, 3 * px)))
        val steps = androidx.compose.ui.graphics.Path().apply {
            moveTo(x(0.0), y(0.0))
            var prev = 0.0
            for (p in ch.steps) { lineTo(x(p.x), y(prev)); lineTo(x(p.x), y(p.y)); prev = p.y }
            if (ch.nowX > 0) lineTo(x(ch.nowX), y(prev))
        }
        if (ch.nowX > 0) {
            val area = androidx.compose.ui.graphics.Path().apply { addPath(steps); lineTo(x(ch.nowX), y(0.0)); close() }
            drawPath(area, text.copy(alpha = 0.08f))
        }
        drawPath(steps, text, style = Stroke(width = 1.8f * px, join = StrokeJoin.Round))
        if (ch.running && ch.projected != null) {
            drawLine(pace, Offset(x(ch.nowX), y(ch.last)), Offset(x(1.0), y(ch.projected)), 1.6f * px,
                pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(5 * px, 4 * px)))
            drawLine(muted.copy(alpha = 0.5f), Offset(x(ch.nowX), top), Offset(x(ch.nowX), y(0.0)), px)
        }
        val s = measurer.measure(ch.start, tick)
        drawText(s, topLeft = Offset(l, size.height - s.size.height))
        val e = measurer.measure(ch.end, tick)
        drawText(e, topLeft = Offset(size.width - r - e.size.width, size.height - e.size.height))
    }
}

/** Money.jsx BudgetEditor (`id` null: a new budget): its limit and currency, its first and last days; delete. */
@Composable
fun BudgetEditorSheet(core: Core, id: String?, onClose: () -> Unit) {
    var view by remember(id) { mutableStateOf<BudgetEditorView?>(null) }
    var form by remember(id) { mutableStateOf<JsonObject?>(null) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    val context = androidx.compose.ui.platform.LocalContext.current
    LaunchedEffect(id) {
        runCatching { core.get(BudgetEditorView.serializer(), "budgetEditor", jsOf(id)) }.onSuccess { view = it; form = it.form }
    }
    val v = view ?: return
    val f = form ?: return
    fun set(k: String, value: String) { form = form!!.with(k, value) }
    fun save() = scope.launch {
        val r = runCatching { core.get(SaveReply.serializer(), "saveBudgetForm", jsOf(id), form!!) }.getOrElse { SaveReply(alert = it.message) }
        if (r.alert != null) ask = Asking(r.alert) else onClose()
    }
    SheetOverlay(onClose) {
        SheetTitle(v.title)
        Muted(v.text, size = 13.sp)
        Field(tr("Limit")) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                TextBox(f.str("limit"), { set("limit", it) }, Modifier.weight(1f), placeholder = "500.000", decimal = true)
                CurrencyBox(f.str("currency"), { set("currency", it) })
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((key, label) in listOf("from" to tr("First day"), "to" to tr("Last day"))) Field(label, Modifier.weight(1f)) {
                Row(Modifier.fillMaxWidth().clip(Pill).background(C.panel).clickable { pickDate(context, f.str(key)) { set(key, it) } }
                    .padding(horizontal = 16.dp, vertical = 12.dp)) { Text(f.str(key), color = C.text, fontSize = 16.sp) }
            }
        }
        SheetActions(tr("Save"), { save() }, onClose, onDelete = if (v.canDelete) ({
            ask = Asking(v.question, tr("Delete")) { scope.launch { runCatching { core.call("deleteBudget", JsonPrimitive(id)) }; onClose() } }
        }) else null)
    }
    ask?.Show { ask = null }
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

/**
 * Money.jsx MoneyGate: `content` while Money is open, else its password (`screen`: on a screen of its own, under
 * "Money"). Once open (`kept`), `content` stays composed under the password while it's asked again (the app in the
 * background), so a sheet half filled in is there as it was once it's given.
 */
@Composable
fun MoneyGate(core: Core?, locked: Boolean, kept: Boolean, modifier: Modifier = Modifier, screen: Boolean = false, content: @Composable () -> Unit) {
    if (core == null) return Box(modifier.fillMaxSize()) { content() }
    Box(modifier.fillMaxSize()) {
        if (!locked || kept) Box(Modifier.fillMaxSize().then(if (locked) Modifier.clearAndSetSemantics {} else Modifier)) { content() }
        if (locked) Box(
            Modifier.fillMaxSize().background(C.bg).clickable(remember { MutableInteractionSource() }, indication = null) {},
        ) { if (screen) LockedScreen(core) else LockBox(core) }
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

/** `.bucket-card`: its name (shared: a tag), its balances; at its top right, its eye. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BucketCardView(b: BucketCard, onClick: () -> Unit, onEye: () -> Unit) {
    Box(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).clickable(onClick = onClick)
            .padding(start = 18.dp, end = 60.dp, top = 14.dp, bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(b.name, color = C.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                if (b.shared) Tag(tr("shared"))
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                for (a in b.balances) Text(amountText(a, 18), color = C.muted, fontSize = 15.sp)
            }
        }
        Box(Modifier.align(Alignment.TopEnd).padding(9.dp)) { EyeButton(b.shown, b.eye, bg = C.bg, color = C.muted, onClick = onEye) }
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
fun EntrySheet(core: Core, bucketId: String?, startSign: Int = -1, entryId: String? = null, onClose: () -> Unit) {
    var sheets by remember { mutableStateOf<MoneySheets?>(null) }
    var form by remember { mutableStateOf<JsonObject?>(null) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    // The picked food, so its name shows in the box: taken from the last search's hits as it's picked (the pick ends
    // the search, so no later search would bring it).
    var picked by remember { mutableStateOf<FoodLabel?>(null) }
    var lastHits by remember { mutableStateOf<List<FoodLabel>>(emptyList()) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        runCatching { core.get(MoneySheets.serializer(), "moneySheets", jsOf(bucketId), jsOf(entryId)) }.onSuccess {
            sheets = it
            form = if (entryId != null) it.entry else it.entry.with("sign", startSign)
            picked = it.picked
        }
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
        SheetTitle(if (entryId != null) tr("Change the entry") else if (sign > 0) tr("Money in") else tr("Money out"))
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
        val opening = f.bool("opening")
        // What it went on first (a category and what in it), then the note.
        if (!opening && sign < 0) BoughtFields(core, s, f, picked, lastHits, { picked = it }, { lastHits = it }, foodFirst = true) { p -> set(*p) }
        // Money in, in a bucket of one person's: maybe what it pays back (counted off that category's spending).
        if (!opening && sign > 0 && bucket?.several != true) {
            BoughtFields(core, s, f, picked, lastHits, { picked = it }, { lastHits = it }) { p -> set(*p) }
            if (f.str("category").isNotEmpty()) Muted(tr("Paid back: counted off this category’s spending."), size = 13.sp)
        }
        Field(tr("Note")) { TextBox(f.str("note"), { set("note" to it) }, placeholder = tr("What for…")) }
        SwitchRow(tr("Opening balance"), tr("what it held before you tracked it: not income or spending"), opening, onChange = { set("opening" to it) })
        if (!opening && sign > 0 && bucket?.several == true) PooledSwitch(f.bool("pooled")) { set("pooled" to it) }
        SheetActions(tr("Save"), { save() }, onClose)
    }
    // A food unlinked or changed elsewhere: its name no longer the picked one's.
    LaunchedEffect(product?.str("itemId")) {
        val id = product?.str("itemId") ?: return@LaunchedEffect
        if (picked?.id != id) picked = null
    }
    ask?.Show { ask = null }
}

private const val NEW_CATEGORY = "\u0000new" // the category dropdown's "+ new category…"

/**
 * Money.jsx BoughtFields: what money went out on (or, in, paid back): a category (None, the Foods, those made,
 * "+ new category…" to make one) and what in it with how much of it: the Foods' a food (its unit g by default),
 * another's free text with what it had before as suggestions, and a unit that may stay empty ("1 month"). Changing the category clears the item (but between the two Foods).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BoughtFields(
    core: Core, s: MoneySheets, f: JsonObject, picked: FoodLabel?, lastHits: List<FoodLabel>,
    setPicked: (FoodLabel?) -> Unit, setHits: (List<FoodLabel>) -> Unit, foodFirst: Boolean = false, set: (Array<Pair<String, Any?>>) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var made by remember { mutableStateOf<List<app.shittracker.SelectOption>>(emptyList()) } // categories made here
    var naming by remember { mutableStateOf<String?>(null) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val category = f.str("category")
    val product = f.obj("product")
    // What is a food: a Food's, or money out's before any category (`foodFirst`: the food picked brings its Food).
    val food = if (category.isNotEmpty()) isFood(category) else foodFirst
    var past by remember(category) { mutableStateOf(CategoryItems()) }
    LaunchedEffect(category) {
        if (category.isNotEmpty() && !isFood(category)) runCatching { core.get(CategoryItems.serializer(), "moneyCategoryItems", JsonPrimitive(category)) }.onSuccess { past = it }
    }
    // An old entry's Food, until it's changed to one of the two.
    val old = if (category.isNotEmpty() && s.categories.none { it.value == category } && made.none { it.value == category }) listOf(app.shittracker.SelectOption(category, categoryName(category))) else emptyList()
    val categories = old + s.categories + made.filter { m -> s.categories.none { it.value == m.value } }
    val options = listOf(app.shittracker.SelectOption("", tr("None"))) + categories + app.shittracker.SelectOption(NEW_CATEGORY, tr("+ new category…"))
    // Between the two Foods the food picked stays; another category starts its item afresh.
    fun pick(c: String) {
        if (c == NEW_CATEGORY) naming = ""
        else if (isFood(c) && isFood(category)) set(arrayOf("category" to c))
        else { set(arrayOf("category" to c, "product" to null)); setPicked(null) }
    }
    fun make() = scope.launch {
        val r = runCatching { core.get(CategoryReply.serializer(), "moneyCategoryAdd", JsonPrimitive(naming ?: "")) }.getOrElse { CategoryReply(alert = it.message) }
        val c = r.category
        if (r.alert != null || c == null) { ask = Asking(r.alert ?: ""); return@launch }
        if (categories.none { it.value == c }) made = made + app.shittracker.SelectOption(c, categoryName(c))
        naming = null
        set(arrayOf("category" to c, "product" to null))
    }
    fun productWith(vararg p: Pair<String, String>): JsonObject {
        val base = product ?: js("itemId" to null, "label" to "", "amount" to "", "unit" to if (food) "g" else "")
        return p.fold(base) { o, (k, v) -> o.with(k, v) }
    }
    fun setProduct(vararg p: Pair<String, String>) = set(arrayOf("product" to productWith(*p)))
    // A food picked before a category: its Food too (core.js moneyFoodCategory), changeable.
    fun pickFood(id: String, label: String) {
        if (category.isNotEmpty()) return setProduct("itemId" to id, "label" to label)
        scope.launch {
            val c = runCatching { core.get(CategoryReply.serializer(), "moneyFoodCategory", JsonPrimitive(id)) }.getOrNull()?.category ?: ""
            if (c.isNotEmpty() && categories.none { it.value == c }) made = made + app.shittracker.SelectOption(c, categoryName(c))
            set(arrayOf("category" to c, "product" to productWith("itemId" to id, "label" to label)))
        }
    }
    Field(tr("Category")) {
        val n = naming
        if (n == null) SelectBox(options.firstOrNull { it.value == category }?.label ?: tr("None"), options, category, ::pick, searchable = options.size > 8)
        else Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            TextBox(n, { naming = it }, Modifier.weight(1f), placeholder = tr("Gym, rent…"), onDone = { make() })
            PillButton(tr("Add"), { make() }, padding = PaddingValues(horizontal = 16.dp, vertical = 12.dp))
            PillButton(tr("Cancel"), { naming = null }, bg = C.panel, fg = C.text, padding = PaddingValues(horizontal = 16.dp, vertical = 12.dp))
        }
    }
    if (naming != null || (category.isEmpty() && !foodFirst)) {
        ask?.Show { ask = null }
        return
    }
    Field(tr("What")) {
        if (food) FoodPicker(picked, { q ->
            core.get(ListSerializer(FoodLabel.serializer()), "foodSearch", JsonPrimitive(q), js("oldBefore" to CONCOCTIONS_LAST)).also(setHits)
        }, { id ->
            val hit = lastHits.firstOrNull { it.id == id }
            setPicked(hit)
            pickFood(id, hit?.label ?: "")
        }) else {
            TextBox(product?.str("label") ?: "", { setProduct("label" to it) }, placeholder = tr("What, in {category}…", "category" to category))
            val typed = (product?.str("label") ?: "").trim().lowercase()
            val hints = past.items.filter { it.lowercase() != typed && (typed.isEmpty() || typed in it.lowercase()) }.take(6)
            if (hints.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (h in hints) Chip(h) { setProduct("label" to h) }
            }
        }
        val shown = if (food) product?.str("itemId")?.isNotEmpty() == true else true
        if (shown) Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            TextBox(product?.str("amount") ?: "", { setProduct("amount" to it) }, Modifier.weight(1f), placeholder = tr("quantity"), decimal = true)
            TextBox(product?.str("unit") ?: if (food) "g" else "", { setProduct("unit" to it) }, Modifier.width(120.dp), placeholder = tr("unit"), capitalize = false)
            if (food) PillButton(tr("Unlink"), { set(arrayOf("product" to null)); setPicked(null) }, bg = C.panel, fg = C.text, padding = PaddingValues(horizontal = 14.dp, vertical = 12.dp))
        }
        if (!food && past.units.isNotEmpty() && (product?.str("unit") ?: "").isEmpty())
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (u in past.units.take(6)) Chip(u) { setProduct("unit" to u) }
            }
    }
    ask?.Show { ask = null }
}

/**
 * money.js isFood, categoryName: the categories whose what is a food: the old Food, outside, homemade, and those made
 * with a name "Food (…)" (`food:<kind>`, "Food (luxuroid)").
 */
private fun isFood(c: String) = c == "food" || c.startsWith("food:")
private fun categoryName(c: String) = when {
    c == "food" -> tr("Food")
    c == "food:out" -> tr("Food (outside)")
    c == "food:home" -> tr("Food (homemade)")
    isFood(c) -> tr("Food ({kind})", "kind" to c.removePrefix("food:"))
    else -> c
}

/** Money.jsx CONCOCTIONS_LAST: the money food picker's `oldBefore` past every date, so concoctions are listed last. */
private const val CONCOCTIONS_LAST = "\uffff"

/** A past item or unit to tap (the web's datalist suggestions). */
@Composable
private fun Chip(text: String, onClick: () -> Unit) = Text(text, Modifier.clip(Pill).background(C.panel).clickable(onClick = onClick)
    .padding(horizontal = 14.dp, vertical = 8.dp), color = C.text, fontSize = 14.sp, maxLines = 1)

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
    if (s.buckets.isEmpty()) return NoBuckets(onClose)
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
    val locked = view?.locked == true
    val last = remember { arrayOfNulls<BucketView>(1) } // the last view while open: kept under the password (MoneyGate)
    if (!locked) last[0] = view
    val shown = last[0] // read here, not in the gate's lambda: a new view recomposes it
    val syncError = rememberMoneySync(if (shown?.shared == true) core else null)
    MoneyGate(core, locked, kept = shown != null, screen = true) {
        val view = shown
        if (view?.missing != null) ScreenFrame(tr("Bucket"), onBack = core::back) { Muted(view.missing) }
        else Box(Modifier.fillMaxSize()) {
            ScreenFrame(view?.title ?: "", view?.subtitle?.ifEmpty { null }, onBack = core::back, side = 88.dp, right = {
                if (view != null) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    EyeButton(view.shown, view.eye) { scope.launch { runCatching { core.call("moneyEyeBucket", JsonPrimitive(view.id)) } } }
                    RoundIconButton(tr("Edit bucket"), { editing = true }) { EditIcon() }
                }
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
                for (e in view.history) HistoryRow(e, if (e.editable) ({ sheet = "edit:${e.id}" }) else null) {
                    ask = Asking(tr("Cancel this entry?"), tr("Cancel this entry")) { scope.launch { runCatching { core.call("bucketCancel", JsonPrimitive(e.id)) } } }
                }
                if (view.history.isEmpty()) Muted(tr("Nothing in or out yet."))
            }
            if (view != null) {
                if (editing) BucketEditorSheet(core, view.id, { editing = false }) { editing = false; core.replace("/") }
                when (sheet) {
                    "in", "out" -> EntrySheet(core, view.id, if (sheet == "in") 1 else -1) { sheet = null }
                    "gift" -> GiftSheet(core, view) { sheet = null }
                    else -> sheet?.takeIf { it.startsWith("edit:") }?.let { EntrySheet(core, view.id, entryId = it.removePrefix("edit:")) { sheet = null } }
                }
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
private fun HistoryRow(e: HistoryLine, onEdit: (() -> Unit)?, onCancel: () -> Unit) {
    val struck = if (e.cancelled) TextDecoration.LineThrough else null
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.panel).then(if (onEdit != null) Modifier.clickable(onClick = onEdit) else Modifier).padding(start = 16.dp, end = 10.dp, top = 10.dp, bottom = 10.dp),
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
