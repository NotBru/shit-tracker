package app.shittracker

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

// The views app/src/native/core.js sends: texts already formatted, links as routes. Only what's laid out is here.

/** The sync icon (core.js syncStatus): state off | conflict | syncing | error | unreachable | waiting | synced. */
@Serializable
data class SyncStatus(val state: String, val text: String, val label: String? = null)

/**
 * The homescreen (core.js home): the top bar's (tracker, trackers, user, version), then the tracker's: food's
 * dashboard (the rest, there only for food), body's 7-day averages (`body`).
 */
@Serializable
data class HomeView(
    val tracker: String = "food",
    val trackers: List<TrackerOption> = emptyList(),
    val user: String,
    val version: String? = null,
    val body: BodySummaryView? = null,
    val win: String = "",
    val winName: String = "",
    val title: String = "",
    val dots: List<Boolean> = emptyList(),
    val daily: Boolean = false,
    val prevWin: String = "/",
    val nextWin: String = "/",
    val prevDay: String = "/",
    val nextDay: String? = null,
    val todayView: String? = null,
    val style: String = "bars",
    val rows: List<DashRow> = emptyList(),
    val summary: String = "",
    val failed: String? = null,
    val consumptions: String = "/consumptions",
    val addConsumption: String = "/consumptions?new",
    /** The energy pie, when on (Config); its picture comes from core.js pieScene. */
    val pie: PieRef? = null,
    /** The exercise tracker's dashboard (ExerciseDash.jsx). */
    val exercise: ExerciseDashView? = null,
    /** The money tracker's buckets (Money.jsx BucketList). */
    val money: MoneyHomeView? = null,
)

/** A tracker of the homescreen's dropdown, named in the app's language. */
@Serializable
data class TrackerOption(val key: String, val name: String)

/** The body tracker's homescreen (Body.jsx BodySummary). */
@Serializable
data class BodySummaryView(val weeks: List<BodyWeek>, val maint: Maintenance)

@Serializable
data class PieRef(val id: Int, val square: Boolean)

/**
 * The energy pie as drawn on n × n px (pie.js pieScene): levels are px from 0 kcal (the radius; the square: the height
 * from the bottom), angles in turns from the top (the square shows the right half, x = 2 × turns). Colours [r, g, b].
 */
@Serializable
data class PieScene(
    val id: Int,
    val n: Int,
    val k: Double,
    @kotlinx.serialization.SerialName("S") val top: Double,
    val square: Boolean,
    val full: Double,
    val levels: List<List<PieSeg>>,
    val lines: List<PieLine> = emptyList(),
    val curves: List<List<PiePt?>> = emptyList(),
    val barEdges: List<Double> = emptyList(),
    val barLine: List<Int> = listOf(126, 231, 135),
    val mid: Double,
    val thick: Double,
    val arcs: List<PieArc> = emptyList(),
    val dims: List<PieBand> = emptyList(),
    val errs: List<PieErr> = emptyList(),
    val edges: List<Double> = emptyList(),
)

@Serializable data class PieSeg(val to: Double, val c: List<Int>)
@Serializable data class PieLine(val t: Double, @kotlinx.serialization.SerialName("L0") val l0: Double, @kotlinx.serialization.SerialName("L1") val l1: Double)
@Serializable data class PiePt(val t: Double, @kotlinx.serialization.SerialName("L") val l: Double)
@Serializable data class PieArc(val from: Double, val to: Double, val c: List<Int>)
@Serializable
data class PieBand(
    @kotlinx.serialization.SerialName("L0") val l0: Double,
    @kotlinx.serialization.SerialName("L1") val l1: Double,
    val from: Double, val to: Double, val c: List<Int>,
)
/** An error bar on the eaten ring: its edges from its lower level up, curved (the macro's kcal the same on every ring). */
@Serializable
data class PieErr(val pts: List<PieErrPt>, val c: List<Int>, val hatch: List<Int>)
@Serializable data class PieErrPt(@kotlinx.serialization.SerialName("L") val l: Double, val from: Double, val to: Double)
/** The line under the pie for a ring (pie.js pieReadout). */
@Serializable data class PieText(val bold: String, val text: String)

@Serializable
data class DashRow(
    val key: String,
    val label: String,
    val unit: String,
    /** c-kcal | c-prot | c-fat | c-carb | "" (the value's colour) */
    val color: String,
    val value: String,
    val pm: String,
    val err: String,
    val bar: Bar? = null,
    val ghost: Span? = null,
    val rangeLine: String,
    val budget: Budget? = null,
    /** Style "bars" only: the numbers drawn on the bar (dashboard.js barNotes). */
    val notes: BarNotes? = null,
    val open: String,
)

/** Above the bar: the estimate (lo, value, hi); below: the target (min, max); calories: the budget's segment. */
@Serializable
data class BarNotes(val top: List<Note>, val bottom: List<Note>, val budget: NoteBudget? = null)

/** A number at its place on the bar (`at`, % of its width); kind lo | value | hi | min | max. */
@Serializable
data class Note(val at: Double? = null, val text: String, val kind: String)

/** From the estimate's high end to the max, or back (over), in % of the bar. */
@Serializable
data class NoteBudget(val from: Double? = null, val to: Double? = null, val text: String, val over: Boolean)

/** A target bar, in % of its width (dashboard.js): regions under/ok/over, the fill in pieces, the estimate's tick. */
@Serializable
data class Bar(
    val status: String,
    val dummy: Boolean,
    val minAt: Double? = null,
    val maxAt: Double? = null,
    val fill: Double? = null,
    val end: Double? = null,
    val pieces: List<Piece>,
    val mean: Boolean,
)

@Serializable
data class Piece(val from: Double, val to: Double, val region: String, val hatched: Boolean)

@Serializable
data class Span(val from: Double, val to: Double)

@Serializable
data class Budget(val text: String, val over: Boolean)

/** Export databases (core.js exportFile). */
@Serializable
data class ExportFile(val name: String, val text: String)

// --- Shared parts ---

/** components.jsx MacroLine (core.js macroLine): ok false = "can't compute". */
@Serializable
data class MacroLine(val ok: Boolean, val parts: List<MacroPart> = emptyList())

@Serializable
data class MacroPart(val color: String, val text: String, val pm: String? = null, val after: String = "")

/** A food as pickers list it (core.js foodSearch). */
@Serializable
data class FoodLabel(val id: String, val label: String, val recipe: Boolean = false, val made: String? = null, val per100: String? = null)

/** A nutrient of "Details" (Consumptions.jsx NutrientDetails). */
@Serializable
data class DetailRow(val label: String, val value: String, val pm: String, val unit: String, val missing: Boolean = false)

/** What a save says (core.js): can't ([alert]), asks first ([confirm], then saved again confirmed), or [done]. */
@Serializable
data class SaveReply(val alert: String? = null, val confirm: String? = null, val done: Boolean = false, val id: JsonElement? = null)

// --- Consumptions ---

@Serializable
data class ConsumptionsView(
    val day: String,
    val title: String,
    val user: String,
    val prev: String,
    val next: String,
    val rows: List<ConsumptionRow>,
)

@Serializable
data class ConsumptionRow(
    val id: String,
    val label: String,
    val made: String? = null,
    val line: String,
    val macros: MacroLine,
    val open: String,
    val ask: String,
)

/** core.js consumptionEditor: the consumption and form to send back, and what to show. */
@Serializable
data class ConsumptionEditorReply(val consumption: JsonObject, val form: JsonObject, val view: ConsumptionEditorView)

@Serializable
data class ConsumptionEditorView(
    val title: String,
    val isNew: Boolean,
    val item: FoodLabel? = null,
    val amountLabel: String,
    val amountPlaceholder: String? = null,
    val deltaPlaceholder: String,
    val units: List<String>? = null,
    val ownFood: Boolean,
    val entryErrorPlaceholder: String,
    val expiryPlaceholder: String,
    val spendOptions: List<SelectOption> = emptyList(),
    val max: String? = null,
    val preview: MacroLine? = null,
    val details: List<DetailRow>? = null,
    val components: List<EditorComponent> = emptyList(),
    val total: String? = null,
    val save: String,
    val search: JsonObject,
)

@Serializable
data class EditorComponent(
    val item: FoodLabel? = null,
    val units: List<String>? = null,
    val deltaPlaceholder: String,
    val entryError: String,
    val macros: MacroLine? = null,
)

// --- Info screens ---

/** A piece of rich text (core.js): bold, muted, a colour (warn, kcal, …), small. */
@Serializable
data class Rich(val t: String, val b: Boolean = false, val m: Boolean = false, val c: String? = null, val small: Boolean = false)

/** An `.info-list` row: a muted label, then its text; maybe a tag, a muted "more", a line under it, a link. */
@Serializable
data class InfoItem(
    val label: String? = null,
    val text: List<Rich> = emptyList(),
    val tag: String? = null,
    val more: String? = null,
    val sub: String? = null,
    val link: String? = null,
    /** A component's value of the nutrient it's ranked by (FoodInfo.jsx info-lead). */
    val lead: List<Rich>? = null,
    /** A plain muted note between rows. */
    val note: Boolean = false,
)

/** EnergyChart.jsx (core.js energyChart). */
@Serializable
data class EnergyChartView(val total: String, val totalPm: String, val slices: List<EnergySlice>, val legend: List<EnergyLegendRow>, val note: String)

@Serializable
data class EnergySlice(val label: String, val tone: String, val shade: Double, val share: Double, val kcal: String, val pct: String)

@Serializable
data class EnergyLegendRow(val macro: Boolean, val label: String, val tone: String, val shade: Double, val g: String, val kcal: String, val pct: String)

/** FoodInfo.jsx NutrientTable (core.js nutrientTable). */
@Serializable
data class NutrientTableView(val rows: List<NutrientTableRow>, val missing: Boolean)

@Serializable
data class NutrientTableRow(val label: String, val missing: Boolean, val value: String, val pm: String, val unit: String, val range: String, val cv: String)

@Serializable
data class ConsumptionInfoView(
    val found: Boolean,
    /** Its food, for the nutrition label (null: deleted). */
    val itemId: String? = null,
    val title: String = "",
    val subtitle: String = "",
    val list: List<InfoItem> = emptyList(),
    val macros: MacroLine? = null,
    val failed: Boolean = false,
    val energy: EnergyChartView? = null,
    val table: NutrientTableView? = null,
)

// --- Nutrition label (core.js labelSheet, labelImage) ---

/** A label sheet's choice: {key, text, unit}; `label` on the presets ("Eaten: 2 u"). */
@Serializable
data class LabelPick(val key: String, val text: String, val unit: String, val label: String = "")

@Serializable
data class LabelSheetView(val presets: List<LabelPick>, val start: LabelPick, val units: List<String>)

/** The label as a PNG (base64) and its file name. */
@Serializable
data class LabelImage(val png: String, val name: String)

// --- Temp notes ---

@Serializable
data class NotesView(val user: String, val userId: JsonElement, val keep: String, val rows: List<NoteRow>, val new: JsonObject? = null)

@Serializable
data class NoteRow(
    val note: JsonObject,
    val `when`: String,
    val title: String,
    val done: Boolean,
    val left: String,
    val text: String,
    val pics: List<NotePic>,
)

/** A note's picture: stored ([id]; [have] once it's on this device) or picked and not saved yet ([key]). */
@Serializable
data class NotePic(val id: String? = null, val key: String? = null, val name: String? = null, val have: Boolean = true) {
    val ref get() = id ?: key!!
}

// --- Foods ---

@Serializable
data class FoodsView(val rows: List<FoodRow>)

@Serializable
data class FoodRow(
    val id: String,
    val label: String,
    val recipe: Boolean = false,
    val made: String? = null,
    val conflict: Boolean = false,
    /** A reference database's food: nothing to delete. */
    val readOnly: Boolean = false,
    val per: String,
    val macros: MacroLine,
)

@Serializable
data class FoodEditorReply(val form: JsonObject? = null, val view: FoodEditorView)

@Serializable
data class FoodEditorView(
    val missing: Boolean,
    val isNew: Boolean = false,
    val title: String = "",
    val copyNote: String? = null,
    val external: String? = null,
    val source: Link? = null,
    val units: List<UnitPlaceholders> = emptyList(),
    val expiryPlaceholder: String = "",
    val components: List<EditorComponent> = emptyList(),
    val deltaPlaceholder: String = "",
    val hasComponents: Boolean = false,
    val auto: AutoSum? = null,
    val previewLabel: String = "",
    val preview: MacroLine? = null,
    val nutrients: List<NutrientField> = emptyList(),
    val adder: List<NutrientOption> = emptyList(),
    val category: String = "",
    val spendOptions: List<SelectOption> = emptyList(),
    val sameId: List<String>? = null,
    val canDelete: Boolean = false,
    val search: JsonObject = JsonObject(emptyMap()),
)

@Serializable
data class Link(val text: String, val href: String)

@Serializable
data class UnitPlaceholders(val fromPlaceholder: String, val toPlaceholder: String)

@Serializable
data class AutoSum(val problem: String? = null, val text: String? = null)

@Serializable
data class NutrientField(val key: String, val label: String, val unit: String, val placeholder: String, val core: Boolean, val deltaPlaceholder: String = "")

@Serializable
data class NutrientOption(val key: String, val label: String, val unit: String = "")

@Serializable
data class SelectOption(val value: String, val label: String, val group: String? = null)

@Serializable
data class FoodInfoView(
    val missing: Boolean,
    val per: String = "",
    val unit: String = "",
    val units: List<String> = emptyList(),
    val energy: EnergyChartView? = null,
    val about: String = "",
    val failed: Boolean = false,
    val table: NutrientTableView? = null,
    val list: List<InfoItem> = emptyList(),
)

// --- Targets ---

@Serializable
data class TargetsView(val user: String, val new: JsonObject, val rows: List<TargetRow>)

@Serializable
data class TargetRow(val target: JsonObject, val from: String, val tag: String? = null, val tagText: String? = null, val until: String? = null, val values: String)

@Serializable
data class TargetEditorView(val title: String, val validFrom: String, val rows: List<List<String>>, val nutrients: List<NutrientOption>)

// --- Body measurements ---

@Serializable
data class BodyView(
    val user: String,
    val userId: JsonElement,
    val weeks: List<BodyWeek>,
    val maint: Maintenance,
    val rows: List<BodyRow>,
    val known: JsonElement,
    val fields: List<BodyField>,
)

@Serializable
data class BodyWeek(val label: String, val value: String? = null, val unit: String, val pm: String? = null)

@Serializable
data class Maintenance(val need: String? = null, val value: String? = null, val range: String? = null, val detail: String? = null)

@Serializable
data class BodyRow(val entry: JsonObject, val text: String, val `when`: String)

@Serializable
data class BodyField(val key: String, val label: String, val unit: String, val hint: String? = null, val last: String? = null)

@Serializable
data class BodyEditorView(val title: String, val datetime: String, val texts: Map<String, ValueDelta>, val extra: List<BodyExtra>)

@Serializable
data class ValueDelta(val value: String = "", val delta: String = "")

@Serializable
data class BodyExtra(val label: String = "", val unit: String = "", val value: String = "", val delta: String = "")

@Serializable
data class NameHint(val label: String, val unit: String = "", val near: Boolean = false)

/** saveBody: like [SaveReply], or a name to ask about ([ask]). */
@Serializable
data class BodySaveReply(val alert: String? = null, val ask: BodyAsk? = null, val done: Boolean = false)

@Serializable
data class BodyAsk(val label: String, val near: String, val text: String)

// --- Users ---

@Serializable
data class UsersView(val rows: List<UserRow>, val canDelete: Boolean)

@Serializable
data class UserRow(val user: JsonObject, val name: String, val current: Boolean, val count: String, val deleteText: String)

// --- Config ---

@Serializable
data class ConfigView(val form: JsonObject, val placeholders: Map<String, String>, val references: List<ReferenceDb>, val exerciseDbs: List<ReferenceDb> = emptyList())

@Serializable
data class ReferenceDb(val key: String, val name: String, val about: String)

// --- Search external (Open Food Facts) ---

@Serializable
data class OffSearchView(val rows: List<OffRow>, val empty: String)

@Serializable
data class OffRow(val name: String, val per: String, val subtitle: String? = null, val macros: MacroLine)

// --- Explore ---

@Serializable
data class ExploreView(val title: String, val unknown: Boolean, val dbs: List<ExploreDb>, val rows: List<ExploreRow>, val empty: String)

@Serializable
data class ExploreDb(val name: String, val label: String = "", val on: Boolean)

@Serializable
data class ExploreRow(val id: String, val label: String, val value: String, val pm: String, val text: String)

@Serializable
data class ExplorePicked(val label: String, val per: String, val link: String, val chart: EnergyChartView)

// --- Breakdown ---

@Serializable
data class BreakdownView(
    val unknown: Boolean,
    val title: String,
    val subtitle: String,
    val cls: String = "",
    val total: BdTotal? = null,
    val per: BdPer? = null,
    val views: List<BdViewOption> = emptyList(),
    val view: String = "ranked",
    val empty: String? = null,
    val rows: List<BdEntry> = emptyList(),
    val days: List<BdEntry> = emptyList(),
    val quintiles: List<BdQuintile> = emptyList(),
    val notes: String? = null,
    val failed: String? = null,
    val explore: String = "",
)

@Serializable
data class BdTotal(val value: String, val unit: String, val pm: String, val range: String)

/** "Total | per 100 kcal": which is on, and the route of each. */
@Serializable
data class BdPer(val kcal: Boolean, val total: String, val perKcal: String)

@Serializable
data class BdViewOption(val key: String, val label: String)

/** A bar: the low end, high end and value as fractions of its width. */
@Serializable
data class BdBar(val lo: Double, val hi: Double, val mean: Double, val err: Boolean)

/** A consumption, a group of them (with [members]), or a day. */
@Serializable
data class BdEntry(
    val key: String,
    val group: Boolean,
    val groupId: String? = null,
    val name: String? = null,
    val label: String,
    val made: String? = null,
    val value: String,
    val more: String,
    val bar: BdBar,
    val sub: String,
    val link: String? = null,
    val members: List<BdMember> = emptyList(),
)

@Serializable
data class BdMember(val label: String, val made: String? = null, val value: String, val more: String, val sub: String, val link: String)

@Serializable
data class BdQuintile(val name: String, val keys: List<String>, val info: String)

// --- Time graphs ---

@Serializable
data class SliderStop(val days: Int, val label: String)

@Serializable
data class GraphsView(
    val subtitle: String,
    val span: Int,
    val last: String,
    val today: String,
    val defaultDays: Int,
    val maxDays: Int,
    val stops: List<SliderStop>,
    val stop: Int,
    val list: List<String>,
    val xLabels: List<GraphLabel>,
    val charts: List<GraphChart>,
)

/** A date under the plot, `at` its fraction across. */
@Serializable
data class GraphLabel(val at: Double, val text: String)

/** One chart: `kind` "nutrient" (columns) or "measure" (dots); heights in % of the plot. */
@Serializable
data class GraphChart(
    val kind: String,
    val key: String,
    val label: String,
    val unit: String,
    val cls: String = "",
    val grid: List<GraphLabel>,
    val columns: List<GraphColumn>,
    val week: List<WeekPoint?>,
)

@Serializable
data class GraphColumn(val zones: List<GraphPiece>, val pieces: List<GraphPiece>, val mean: Double? = null, val dot: GraphDot? = null)

@Serializable
data class GraphPiece(val from: Double, val to: Double, val region: String, val hatched: Boolean = false)

@Serializable
data class GraphDot(val at: Double, val lo: Double? = null, val hi: Double? = null)

/** The 7-day average on a day: `x` in columns (the day before the first at −0.5), `lo` and `hi` in % from the top. */
@Serializable
data class WeekPoint(val x: Double, val lo: Double, val hi: Double)

@Serializable
data class GraphReadout(val line1: List<Rich>, val line2: List<Rich>, val link: String? = null)

// --- Backup ---

/** core.js language: the device's language, the button's label, and es.js's texts (none in English). */
@Serializable
data class LanguageView(val lang: String = "en", val label: String = "EN", val strings: Map<String, String> = emptyMap())

@Serializable
data class BackupView(
    val on: Boolean,
    val status: String? = null,
    val synced: Boolean = false,
    val conflicts: Int = 0,
    val conflictLabel: Boolean = true,
)

@Serializable
data class BackupConflict(val title: String = "", val label: String = "", val fields: List<ConflictField> = emptyList(), val note: String? = null)

@Serializable
data class ConflictField(val name: String, val here: String, val there: String)

/** The secret, its link, and the link's QR code: rows of "1" (dark) and "0". */
@Serializable
data class BackupSecret(val secret: String, val link: String, val qr: List<String>)

/** A Backup action's answer: an [alert], a question before going on ([confirm]; [switching] first), or [done]. */
@Serializable
data class BackupReply(val alert: String? = null, val confirm: String? = null, val switching: Boolean = false, val done: String? = null)

// --- Exercise tracker (core.js sets, setEditor, exercises, exerciseEditor, exTargets, exTargetEditor) ---

@Serializable
data class SetsView(val day: String, val title: String, val user: String, val today: Boolean = false, val prev: String, val next: String, val new: JsonObject, val sessions: List<SetSession> = emptyList()) {
    /** A new set: now on today's page (stamped here, see [stamped]), else that day at noon. */
    fun newSet() = if (today) new.stamped("datetime") else new
}

/** A day's sets in a session ("No session": `time` null): per exercise, per the same values. */
@Serializable
data class SetSession(val key: String, val name: String, val time: String? = null, val exercises: List<SetExercise> = emptyList())

@Serializable
data class SetExercise(val key: String, val label: String, val groups: List<SetGroup> = emptyList())

/** Sets with the same values ("weight: 16 kg, reps: 6"), a circle each; `again`, ↻+'s new set like them. */
@Serializable
data class SetGroup(val text: String, val sets: List<SetDot> = emptyList(), val again: JsonObject)

@Serializable
data class SetDot(val set: JsonObject, val time: String, val rest: String? = null)

/** core.js sessions: newest first; `new`, what "+ add session" opens (a new one, or the running one ending now). */
@Serializable
data class SessionsView(val user: String, val new: JsonObject, val rows: List<SessionRow> = emptyList()) {
    /** Stamped now (see [stamped]): a new one's start, or the running one's end. */
    fun open() = if (new["id"] == null) new.stamped("start") else new.stamped("end")
}

@Serializable
data class SessionRow(val session: JsonObject, val name: String, val running: Boolean = false, val line: String, val deleteText: String)

/** A session's texts: end "" while running. */
@Serializable
data class SessionForm(val name: String = "", val start: String = "", val end: String = "", val effort: String = "")

@Serializable
data class SessionEditorView(val title: String, val isNew: Boolean, val ending: Boolean = false, val form: SessionForm)

@Serializable
data class ExerciseLabel(val id: String, val label: String, val fields: String = "")

@Serializable
data class SetEditorView(
    val title: String,
    val isNew: Boolean,
    val datetime: String,
    val texts: Map<String, ValueDelta> = emptyMap(),
    val exercise: ExerciseLabel? = null,
    val rows: List<SetEditorRow> = emptyList(),
    val preview: List<FormulaResult>? = null,
)

@Serializable
data class SetEditorRow(
    val key: String, val label: String, val unit: String = "", val hint: String? = null, val last: String = "", val deltaPlaceholder: String = "",
    /** Shown and saved while nothing's typed (a reference exercise's added weight: 0). */
    val default: String? = null,
)

@Serializable
data class FormulaResult(val name: String, val text: String)

@Serializable
data class ExercisesView(val rows: List<ExerciseRow>)

@Serializable
data class ExerciseRow(val exercise: JsonObject, val label: String, val fields: String, val readOnly: Boolean = false)

@Serializable
data class ExerciseEditorView(
    val form: JsonObject,
    val names: JsonObject,
    val title: String,
    val problems: List<String?> = emptyList(),
    val newField: JsonObject,
    val newFormula: JsonObject,
    val efforts: List<SelectOption>,
    val formulasHelp: String,
    /** A reference database's exercise: saving makes a copy (this says so), and there's nothing to delete. */
    val note: String? = null,
    val canDelete: Boolean = true,
)

@Serializable
data class ExTargetsView(val user: String, val new: JsonObject, val help: String, val rows: List<ExTargetRow>)

@Serializable
data class ExTargetRow(
    val target: JsonObject,
    val from: String,
    val tag: String? = null,
    val tagText: String? = null,
    val until: String? = null,
    val blocks: List<ExTargetBlock>,
)

@Serializable
data class ExTargetBlock(val label: String, val checks: List<ExCheckRow>)

/** A check as listed; `met` on the active target: ok, no, broken (its exercise or a field it uses is gone). */
@Serializable
data class ExCheckRow(val met: String? = null, val formula: String, val window: String)

@Serializable
data class ExTargetEditorView(
    val title: String,
    val isNew: Boolean,
    val validFrom: String,
    val blocks: List<JsonObject>,
    val problems: List<List<String?>> = emptyList(),
    val exercises: List<SelectOption>,
    val windows: List<SelectOption>,
)

// --- Exercise dashboard (core.js home's `exercise`, exerciseTrend) ---

@Serializable
data class ExerciseDashView(
    val empty: String? = null, val cards: List<ExCard> = emptyList(),
    // What's compared: sessions, weeks or months (core.js setExerciseCompare).
    val compareTitle: String = "", val compare: String = "session", val compareLabel: String = "", val compares: List<SelectOption> = emptyList(),
)

/** An exercise's card: its last two sessions compared per attribute (avg, std: prev → last, the change) and by best sets. */
@Serializable
data class ExCard(
    val id: String,
    val label: String,
    val `when`: String,
    val rows: List<ExRow> = emptyList(),
    /** "Best set by": per field and formula, each session's max set by its vector (ExerciseDash.jsx bestSetRows). */
    val best: List<ExBest> = emptyList(),
    val charted: List<SelectOption> = emptyList(),
    val preferred: String? = null,
    val stop: Int = 0,
    /** The sessions' card: one value a session (no average and max). */
    val single: Boolean = false,
)

@Serializable data class ExRow(val label: String, val unit: String = "", val cells: List<ExCell>)
@Serializable data class ExCell(val prev: String, val last: String, val diff: String? = null)
/** A vector's max in each session: its parts (`prev` null with one session), last against previous (up | down | same). */
@Serializable data class ExBest(val key: String, val label: String, val prev: List<ExPart>? = null, val last: List<ExPart> = emptyList(), val cmp: String = "same")
/** A part of a vector ("80 kg"); the head is the attribute it's the max by. */
@Serializable data class ExPart(val key: String, val text: String, val head: Boolean = false)

/** A trend: points and ticks at 0–1 across and up the chart. */
@Serializable
data class ExTrend(
    val stops: Int,
    val stop: Int,
    val span: String,
    val start: String,
    val end: String,
    val points: List<ExPoint> = emptyList(),
    val ticks: List<ExTick> = emptyList(),
    val empty: String? = null,
    val single: Boolean = false,
)

@Serializable data class ExPoint(val x: Double, val avg: Double, val max: Double)
@Serializable data class ExTick(val y: Double, val text: String)

// --- Money (core.js moneyHome, moneySheets, bucketScreen, bucketEditor, moneyPeople) ---

@Serializable
data class MoneyHomeView(
    val buckets: List<BucketCard> = emptyList(),
    val archived: List<BucketCard> = emptyList(),
    /** Money's password not given yet (moneyLock.js): nothing of the money came. */
    val locked: Boolean = false,
    val hasLock: Boolean = false,
    /** "Set a password" / "Change the password". */
    val password: String = "",
    /** The eye for every amount (moneyLock.js): whether they show, its label. */
    val allShown: Boolean = false,
    val eyeAll: String = "",
    /** Budgets running or to come, and past ones (folded). */
    val budgets: List<BudgetCardView> = emptyList(),
    val past: List<BudgetCardView> = emptyList(),
    val pastTitle: String = "",
    /** Spending per category (core.js spendingCard) and the runway (runwayCard). */
    val spending: SpendingView? = null,
    val runway: RunwayView? = null,
    /** "Buckets (n)": the fold the buckets are in. */
    val bucketsTitle: String = "",
    val bucketsOpen: Boolean = false,
)

/** A bucket on the homescreen: its balances behind its eye (`shown`; `eye`, its label). */
@Serializable
data class BucketCard(val id: String, val name: String, val shared: Boolean = false, val balances: List<MoneyAmount> = emptyList(),
    val shown: Boolean = false, val eye: String = "")

/** Money.jsx CategoriesCard: spending per category over a period, in one currency. */
@Serializable
data class SpendingView(
    val title: String,
    val period: String,
    val periods: List<SelectOption> = emptyList(),
    val periodLabel: String = "",
    val total: MoneyAmount,
    val rows: List<SpendRow> = emptyList(),
    val empty: String? = null,
    val missing: String? = null,
    /** Its own eye (moneyLock.js isSpendingShown): whether the amounts show, and what the eye says. */
    val shown: Boolean = false,
    val eye: String = "",
)

/** A category's line: its name, how many entries, the amount, its share of the total, its bar (0–1 of the biggest). */
@Serializable data class SpendRow(val name: String, val n: Int = 0, val amount: String, val share: String, val bar: Double = 0.0, val entries: List<SpendEntry> = emptyList())
/** One entry of a category's: when ("12-12 15:11"), its what (null: none, the note shows), the amount counted. */
@Serializable data class SpendEntry(val id: String, val `when`: String, val what: String? = null, val note: String = "", val amount: String)

/** Money.jsx RunwayCard: until when the money lasts ("until …", "n days"; `none`: no spending yet), the sums behind it. */
@Serializable
data class RunwayView(val title: String, val until: String? = null, val days: String? = null, val none: String? = null, val line: String = "", val missing: String? = null)

/** Money.jsx ViewEditor: the currency to count in and every other currency's rate. */
@Serializable data class MoneyViewEditor(val title: String, val text: String, val currency: String, val rates: List<RateRow> = emptyList())
@Serializable data class RateRow(val currency: String, val value: String = "", val placeholder: String = "")

/** A budget's card (core.js budgetCard): its texts and chart. */
@Serializable
data class BudgetCardView(
    val id: String,
    val title: String,
    val span: String,
    val tag: String? = null,
    val left: MoneyAmount,
    val leftNote: String = "",
    /** "Default alive" / "Default dead" (null before it starts), and the pace's numbers. */
    val status: String? = null,
    val alive: Boolean = true,
    val statusNote: String = "",
    val chart: BudgetChartView,
)

/** A budget's chart, 0–1 across (its days) and up: spent so far as steps, now, the limit, where the pace leads. */
@Serializable
data class BudgetChartView(
    val steps: List<ChartPoint> = emptyList(),
    val nowX: Double = 0.0,
    val last: Double = 0.0,
    val limit: Double = 1.0,
    val projected: Double? = null,
    val running: Boolean = false,
    val ticks: List<ChartTick> = emptyList(),
    val start: String = "",
    val end: String = "",
)

@Serializable data class ChartPoint(val x: Double, val y: Double)
@Serializable data class ChartTick(val y: Double, val text: String)

/** A budget's editor (core.js budgetEditor). */
@Serializable
data class BudgetEditorView(val title: String, val text: String, val form: JsonObject, val canDelete: Boolean = false, val question: String = "")

/** A category made from the +/− sheet (core.js moneyCategoryAdd): it, or why not. */
@Serializable data class CategoryReply(val category: String? = null, val alert: String? = null)

/** A category's past items and units (core.js moneyCategoryItems). */
@Serializable data class CategoryItems(val items: List<String> = emptyList(), val units: List<String> = emptyList())

/** An amount: `pos` green, `neg` red (Money.jsx signClass). */
@Serializable data class MoneyAmount(val amount: String, val currency: String, val pos: Boolean = false, val neg: Boolean = false)

/** The +/− and move sheets: the user's buckets, currencies known, each sheet's new form (kept as core.js made it). */
@Serializable
data class MoneySheets(val buckets: List<SheetBucket>, val currencies: List<String> = emptyList(), val categories: List<SelectOption> = emptyList(),
    val entry: JsonObject, val move: JsonObject, val picked: FoodLabel? = null)

@Serializable
data class SheetBucket(val id: String, val name: String, val currencies: List<String> = emptyList(), val several: Boolean = false)

@Serializable
data class MovePreview(val exchange: Boolean, val received: String, val unitOf: String = "", val otherOf: String = "")

@Serializable
data class BucketView(
    val id: String,
    /** Money's password not given yet: nothing else came. */
    val locked: Boolean = false,
    /** No such bucket here (deleted, or gone for everyone). */
    val missing: String? = null,
    val title: String = "",
    val subtitle: String = "",
    val shared: Boolean = false,
    val several: Boolean = false,
    val balances: List<MoneyAmount> = emptyList(),
    val people: List<BucketPerson> = emptyList(),
    val waiting: String? = null,
    val asks: String? = null,
    val settle: List<SettleRow> = emptyList(),
    val pending: List<PendingRow> = emptyList(),
    val even: String? = null,
    val history: List<HistoryLine> = emptyList(),
    val currencies: List<String> = emptyList(),
    /** Its amounts behind its eye: whether they show, the eye's label. */
    val shown: Boolean = false,
    val eye: String = "",
)

/** A person's share in each currency (none: 0). */
@Serializable data class BucketPerson(val name: String, val amounts: List<MoneyAmount> = emptyList())

@Serializable
data class SettleRow(val text: String, val amount: String, val mine: Boolean = false, val pay: JsonObject, val question: String)

@Serializable
data class PendingRow(val id: String, val text: String, val amount: String, val waiting: String? = null, val canConfirm: Boolean = false)

@Serializable
data class HistoryLine(
    val id: String,
    val delta: MoneyDelta,
    val what: String = "",
    val price: String? = null,
    val meta: String = "",
    val cancelled: Boolean = false,
    val cancelling: Boolean = false,
    val canCancel: Boolean = false,
    /** A + or − of a bucket nobody else is in: tapped, it changes (money.js canEdit). */
    val editable: Boolean = false,
)

@Serializable data class MoneyDelta(val text: String, val cls: String = "")

@Serializable
data class BucketEditorView(
    val isNew: Boolean,
    val title: String,
    val form: JsonObject,
    val users: List<IdName> = emptyList(),
    val people: List<EditorPerson> = emptyList(),
    val others: List<String> = emptyList(),
    val note: String = "",
    val archived: Boolean = false,
    val shared: Boolean = false,
    val asked: Boolean = false,
    val deleteLabel: String = "",
    val deleteQuestion: String? = null,
)

@Serializable data class IdName(val id: String, val name: String)
@Serializable data class EditorPerson(val key: String, val name: String, val locked: Boolean = false)

@Serializable data class DeleteReply(val gone: Boolean = false)

@Serializable
data class PeopleView(val user: String = "", val locked: Boolean = false, val list: List<PersonRow> = emptyList(), val mine: PersonLinkQr? = null, val noBackup: String? = null)

@Serializable data class PersonRow(val id: String, val name: String, val short: String, val question: String)
@Serializable data class PersonLinkQr(val link: String, val qr: List<String>)
@Serializable data class PersonIntro(val text: String, val locked: Boolean = false)

/** Money's password sheet: its title and what it says (core.js moneyPasswordSheet). */
@Serializable data class PasswordSheetText(val title: String, val text: String)

/** A user whose Money is locked, asked for before Export or Import (core.js dataLocks). */
@Serializable data class DataLock(val id: String, val label: String)
