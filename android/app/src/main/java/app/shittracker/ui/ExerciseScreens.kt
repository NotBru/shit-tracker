package app.shittracker.ui

import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.draw.drawBehind
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.Spacer
import app.shittracker.SetDot
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.shittracker.Core
import app.shittracker.ExTargetEditorView
import app.shittracker.ExTargetsView
import app.shittracker.ExerciseEditorView
import app.shittracker.ExerciseLabel
import app.shittracker.ExercisesView
import app.shittracker.SaveReply
import app.shittracker.SetEditorView
import app.shittracker.SetsView
import app.shittracker.stamped
import app.shittracker.ValueDelta
import app.shittracker.bridgeJson
import app.shittracker.get
import app.shittracker.js
import app.shittracker.objects
import app.shittracker.pairs
import app.shittracker.str
import app.shittracker.strOrNull
import app.shittracker.with
import app.shittracker.withAt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// The exercise tracker, native: ports of app/src/screens/Sets.jsx, Exercises.jsx and ExerciseTargets.jsx. What they
// show and every check of what's typed come from the web app (core.js sets, setEditor, exercises, exerciseEditor,
// exTargets, exTargetEditor; the logic is app/src/exercise.js and formula.js).

private val mono = TextStyle(color = C.text, fontSize = 14.sp, fontFamily = FontFamily.Monospace)
private val small = PaddingValues(horizontal = 12.dp, vertical = 9.dp)
private val smallText = TextStyle(color = C.text, fontSize = 14.sp)

/** A key for a new field or formula, as exercise.js newKey makes them: "k" and six base-36 digits. */
private fun newKey() = "k" + (1..6).joinToString("") { java.security.SecureRandom().nextInt(36).toString(36) }

/** "×": removes a row of an editor's list. */
@Composable
private fun RemoveButton(label: String = tr("Remove"), onClick: () -> Unit) =
    SmallIconButton(label, onClick) { Text("×", color = C.text, fontSize = 18.sp) }

/** A formula's problem, under it (`small.warn`). */
@Composable
private fun Problem(text: String?) { if (text != null) Text(text, color = C.warn, fontSize = 13.sp) }

// --- Sets ---------------------------------------------------------------------------------------------------------

private val again = svgPath("M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4h-4M12 9v6M9 12h6")

/** ↻+: a plus inside a looping arrow (Sets.jsx AgainIcon). */
@Composable
private fun AgainIcon() = Canvas(Modifier.size(18.dp)) {
    scale(size.width / 24f, size.height / 24f, pivot = Offset.Zero) {
        drawPath(again, C.muted, style = Stroke(width = 2.2f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/** Sets.jsx `.set-times`: a line down the left, a circle on it per set; its time, the rest before it, its values, ›. */
@Composable
private fun SetTimeline(sets: List<Pair<SetDot, String>>, onEdit: (JsonObject) -> Unit) {
    val line = C.line
    Column(Modifier.fillMaxWidth().padding(start = 6.dp, bottom = 4.dp).drawBehind {
        drawLine(line, androidx.compose.ui.geometry.Offset(1.dp.toPx(), 0f), androidx.compose.ui.geometry.Offset(1.dp.toPx(), size.height), 2.dp.toPx())
    }) {
        for ((d, text) in sets) Row(
            Modifier.fillMaxWidth().clickable(role = Role.Button) { onEdit(d.set) }
                .semantics { contentDescription = tr("Edit set at {time}", "time" to d.time) }.padding(end = 6.dp, top = 9.dp, bottom = 9.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(Modifier.offset(x = (-5).dp).size(12.dp).clip(CircleShape).background(C.mustard))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(buildAnnotatedString {
                    append(d.time)
                    d.rest?.let { withStyle(SpanStyle(color = C.muted, fontSize = 13.sp)) { append(" · " + tr("rest {time}", "time" to it)) } }
                }, color = C.text, fontSize = 16.sp)
                Muted(text, size = 13.sp)
            }
            Chevron(C.muted, 18.dp, 180f)
        }
    }
}

/**
 * A day's sets (Sets.jsx), by session, then exercise, then the same values, newest first: a circle per set (tapped:
 * its editor), and ↻+, a new set of the same, now, with its values. Tapping the exercise or any of its values unfolds
 * the exercise's timeline: a row per set, its time, the rest since the set before it (any exercise) and its values,
 * tapped to edit.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SetsScreen(view: SetsView?, core: Core, editing: JsonObject?, onEdit: (JsonObject?) -> Unit) {
    val context = LocalContext.current
    var unfolded by remember { mutableStateOf(emptySet<String>()) } // exercises (session|exercise) showing their timeline
    Box(Modifier.fillMaxSize()) {
        ScreenFrame(tr("Sets"), view?.user, onBack = core::back, right = {
            RoundIconButton(tr("Pick day"), { view?.let { v -> pickDate(context, v.day) { core.replace("/sets?day=$it") } } }) { Text("📅", fontSize = 18.sp) }
        }) {
            if (view == null) return@ScreenFrame
            Row(Modifier.fillMaxWidth().padding(bottom = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                RoundIconButton(tr("Previous day"), { core.replace(view.prev) }) { Chevron() }
                Text(view.title, color = C.text, fontWeight = FontWeight.SemiBold)
                RoundIconButton(tr("Next day"), { core.replace(view.next) }) { Chevron(rotation = 180f) }
            }
            AddRow(tr("+ add set"), { onEdit(view.newSet()) })
            // Sets.jsx: by session, then exercise, then the same values; a circle per set (tapped: edit it).
            for (session in view.sessions) key(session.key) {
                Row(Modifier.fillMaxWidth().padding(start = 4.dp, end = 4.dp, top = 14.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Bottom) {
                    Text(session.name, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    session.time?.let { Muted(it, size = 13.sp) }
                }
                for (e in session.exercises) key(e.key) {
                    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).padding(start = 18.dp, end = 10.dp, top = 14.dp, bottom = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        val ek = "${session.key}|${e.key}"
                        val open = ek in unfolded
                        val toggle = { unfolded = if (open) unfolded - ek else unfolded + ek }
                        Text(e.label, Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = toggle).padding(end = 8.dp),
                            color = C.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        for (g in e.groups) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(g.text, Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = toggle).padding(vertical = 4.dp),
                                color = if (open) C.mustard else C.text, fontSize = 15.sp)
                            FlowRow(Modifier.widthIn(max = 120.dp), horizontalArrangement = Arrangement.End) {
                                for (d in g.sets) Box(
                                    Modifier.size(24.dp, 28.dp).clickable(role = Role.Button) { onEdit(d.set) }
                                        .semantics { contentDescription = tr("Edit set at {time}", "time" to d.time) },
                                    contentAlignment = Alignment.Center,
                                ) { Box(Modifier.size(12.dp).clip(CircleShape).background(C.mustard)) }
                            }
                            ListIconButton(tr("Again: a new set like this one, now"), { onEdit(g.again.stamped("datetime")) }) { AgainIcon() }
                        }
                        // The whole exercise's sets here, newest first (ISO times sort as text).
                        if (open) SetTimeline(e.groups.flatMap { g -> g.sets.map { it to g.text } }
                            .sortedByDescending { (d, _) -> (d.set["datetime"] as? JsonPrimitive)?.content ?: "" }) { onEdit(it) }
                    }
                }
            }
        }
        if (editing != null) SetEditor(core, editing) { onEdit(null) }
    }
}

private val textsSer = MapSerializer(String.serializer(), ValueDelta.serializer())

/**
 * A set (Sets.jsx SetEditor): when, the exercise (or "+ new exercise", whose sheet opens on top and picks it once
 * saved), a value and ± Δ per field and effort, and what the formulas give for what's typed.
 */
@Composable
private fun SetEditor(core: Core, set: JsonObject, onClose: () -> Unit) {
    var view by remember(set) { mutableStateOf<SetEditorView?>(null) }
    var datetime by remember(set) { mutableStateOf("") }
    var exerciseId by remember(set) { mutableStateOf(set.strOrNull("exerciseId")) }
    var texts by remember(set) { mutableStateOf<Map<String, ValueDelta>>(emptyMap()) }
    var creating by remember { mutableStateOf<String?>(null) } // the new exercise's name, while its sheet is open
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    fun args() = js("set" to set, "exerciseId" to exerciseId, "texts" to bridgeJson.encodeToJsonElement(textsSer, texts), "datetime" to datetime)
    LaunchedEffect(set) {
        try {
            val v = core.get(SetEditorView.serializer(), "setEditor", js("set" to set, "exerciseId" to exerciseId))
            datetime = v.datetime; texts = v.texts; view = v
        } catch (e: CancellationException) { throw e } catch (e: Exception) { ask = Asking(e.message ?: tr("Couldn't open it.")) }
    }
    LaunchedEffect(exerciseId, texts, datetime) {
        if (view == null) return@LaunchedEffect
        try { view = core.get(SetEditorView.serializer(), "setEditor", args()) } catch (e: CancellationException) { throw e } catch (_: Exception) {}
    }
    val v = view
    if (v == null) { ask?.Show { ask = null; onClose() }; return }
    fun put(key: String, value: String? = null, delta: String? = null) {
        // Nothing typed yet: the row's default stays (a ± typed first keeps the added weight's 0).
        val cur = texts[key] ?: ValueDelta(v.rows.firstOrNull { it.key == key }?.default ?: "")
        texts = texts + (key to ValueDelta(value ?: cur.value, delta ?: cur.delta))
    }
    fun save() = scope.launch {
        val r = runCatching { core.get(SaveReply.serializer(), "saveSet", args()) }.getOrElse { SaveReply(alert = tr("Couldn't save: {error}", "error" to it.message)) }
        if (r.alert != null) ask = Asking(r.alert) else onClose()
    }
    SheetOverlay(onClose) {
        SheetTitle(v.title)
        Field(tr("Date and time")) { DateTimeBox(datetime) { datetime = it } }
        Field(tr("Exercise")) {
            ExercisePicker(core, v.exercise, { exerciseId = it }, onNew = { creating = it })
        }
        if (v.exercise != null) Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(Modifier.weight(1f))
                Text(tr("value"), Modifier.width(96.dp), color = C.muted, fontSize = 12.sp, textAlign = TextAlign.Center)
                Text("± Δ", Modifier.width(80.dp), color = C.muted, fontSize = 12.sp, textAlign = TextAlign.Center)
            }
            for (r in v.rows) Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(buildAnnotatedString {
                        append(r.label)
                        withStyle(SpanStyle(color = C.muted, fontSize = 12.sp)) { append(" ${r.unit}") }
                    }, color = C.text, fontSize = 14.sp)
                    r.hint?.let { Muted(it, size = 12.sp) }
                }
                TextBox(texts[r.key]?.value ?: r.default ?: "", { put(r.key, value = it) }, Modifier.width(96.dp), placeholder = r.last, decimal = true,
                    contentPadding = small, textStyle = smallText)
                DeltaBox(texts[r.key]?.delta ?: "", r.deltaPlaceholder, { put(r.key, delta = it) }, Modifier.width(80.dp), small = true)
            }
        }
        v.preview?.let { p ->
            Text(buildAnnotatedString {
                p.forEachIndexed { i, f ->
                    if (i > 0) append(" · ")
                    withStyle(SpanStyle(color = C.muted)) { append(f.name) }
                    append(" ${f.text}")
                }
            }, color = C.text, fontSize = 14.sp)
        }
        SheetActions(tr("Save"), { save() }, onClose, onDelete = if (v.isNew) null else ({
            ask = Asking(tr("Delete this set?"), tr("Delete")) { scope.launch { runCatching { core.call("deleteSet", set["id"] ?: JsonNull) }; onClose() } }
        }))
    }
    creating?.let { name -> ExerciseEditor(core, null, name, onSaved = { exerciseId = it }) { creating = null } }
    ask?.Show { ask = null }
}

/**
 * Exercises.jsx ExercisePicker: a search box over the user's exercises (core.js exerciseSearch); tapping one (or Done,
 * for the first) picks it. "+ new exercise" under it: a new one, named from what's typed.
 */
@Composable
private fun ExercisePicker(core: Core, picked: ExerciseLabel?, onPick: (String) -> Unit, onNew: (String) -> Unit) {
    var query by remember { mutableStateOf<String?>(null) } // null = closed
    var hits by remember { mutableStateOf<List<ExerciseLabel>>(emptyList()) }
    val focus = LocalFocusManager.current
    LaunchedEffect(query) {
        val q = query ?: return@LaunchedEffect
        try { hits = core.get(ListSerializer(ExerciseLabel.serializer()), "exerciseSearch", JsonPrimitive(q)) }
        catch (e: CancellationException) { throw e } catch (_: Exception) { hits = emptyList() }
    }
    fun pick(x: ExerciseLabel) { onPick(x.id); focus.clearFocus() }
    Column {
        TextBox(query ?: picked?.label ?: "", { query = it }, placeholder = tr("Search exercises…"),
            onFocus = { query = if (it) "" else null }, onDone = { hits.firstOrNull()?.let(::pick) ?: focus.clearFocus() })
        Text(tr("+ new exercise"), Modifier.clickable { onNew((query ?: "").trim()); focus.clearFocus() }.padding(start = 12.dp, top = 6.dp, bottom = 2.dp),
            color = C.accent, fontWeight = FontWeight.Medium)
        if (query != null) PickerList(hits.size, tr("No match")) { i ->
            val x = hits[i]
            PickerRow(i == 0, { pick(x) }) {
                Text(buildAnnotatedString {
                    append(x.label)
                    withStyle(SpanStyle(color = C.muted, fontSize = 13.sp)) { append(" · ${x.fields}") }
                }, color = C.text)
            }
        }
    }
}

// --- Exercises ----------------------------------------------------------------------------------------------------

/** The user's exercises (Exercises.jsx): a search box, "+ add new exercise", the exercises found. */
@Composable
fun ExercisesScreen(view: ExercisesView?, query: String, onQuery: (String) -> Unit, core: Core, editing: JsonObject?, onEdit: (JsonObject?) -> Unit) {
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    Box(Modifier.fillMaxSize()) {
        ScreenFrame(tr("Exercises"), onBack = core::back) {
            TextBox(query, onQuery, Modifier.padding(bottom = 4.dp), placeholder = tr("Search exercises…"), imeAction = androidx.compose.ui.text.input.ImeAction.Search)
            AddRow(tr("+ add new exercise"), { onEdit(JsonObject(emptyMap())) })
            // A reference database's exercise is read-only: no 🗑 (its slot kept, so the rows line up).
            for (r in view?.rows ?: emptyList()) ListCard({ onEdit(r.exercise) }, trashGap = r.readOnly, onDelete = if (r.readOnly) null else ({
                scope.launch {
                    val q = runCatching { (core.call("deleteExerciseQuestion", r.exercise) as JsonPrimitive).content }.getOrNull() ?: return@launch
                    ask = Asking(q, tr("Delete")) { scope.launch { runCatching { core.call("deleteExercise", r.exercise) } } }
                }
            })) {
                Text(r.label, color = C.text, fontSize = 16.sp)
                Muted(r.fields, size = 13.sp)
            }
        }
        // {} is a new one.
        if (editing != null) ExerciseEditor(core, editing.takeIf { it["id"] != null }, "") { onEdit(null) }
    }
    ask?.Show { ask = null }
}

/**
 * An exercise's sheet (Exercises.jsx ExerciseEditor): name, attributes, fields, effort, formulas, each formula checked
 * as typed. Renaming a field or formula renames it in the formulas too (core.js exerciseEditor, from the names it last
 * returned). `onSaved(id)`: after saving (the set editor picks the new one).
 */
@Composable
fun ExerciseEditor(core: Core, exercise: JsonObject?, name: String, onSaved: (String) -> Unit = {}, onClose: () -> Unit) {
    var view by remember(exercise) { mutableStateOf<ExerciseEditorView?>(null) }
    var form by remember(exercise) { mutableStateOf<JsonObject?>(null) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    var focusKey by remember { mutableStateOf<String?>(null) }
    val requesters = remember { HashMap<String, FocusRequester>() }
    val scope = rememberCoroutineScope()
    val ser = ExerciseEditorView.serializer()
    LaunchedEffect(exercise) {
        try {
            val v = core.get(ser, "exerciseEditor", js("exercise" to exercise, "name" to name))
            view = v; form = v.form
        } catch (e: CancellationException) { throw e } catch (e: Exception) { ask = Asking(e.message ?: tr("Couldn't open it.")) }
    }
    LaunchedEffect(form) {
        val v = view ?: return@LaunchedEffect
        val sent = form ?: return@LaunchedEffect
        if (sent == v.form) return@LaunchedEffect
        try {
            val r = core.get(ser, "exerciseEditor", js("exercise" to exercise, "form" to sent, "names" to v.names))
            // Typed since it was asked: dropped (the next one renames from the same names).
            if (form != sent) return@LaunchedEffect
            view = r
            form = r.form
        } catch (e: CancellationException) { throw e } catch (_: Exception) {}
    }
    val v = view
    val f = form
    if (v == null || f == null) { ask?.Show { ask = null; onClose() }; return }
    fun set(key: String, value: Any?) { form = f.with(key, value) }
    fun save() = scope.launch {
        val r = runCatching { core.get(SaveReply.serializer(), "saveExercise", exercise ?: JsonNull, f) }
            .getOrElse { SaveReply(alert = tr("Couldn't save: {error}", "error" to it.message)) }
        if (r.alert != null) ask = Asking(r.alert)
        else { (r.id as? JsonPrimitive)?.content?.let(onSaved); onClose() }
    }
    val fields = f.objects("fields")
    val formulas = f.objects("formulas")
    SheetOverlay(onClose) {
        SheetTitle(v.title)
        v.note?.let { Muted(it, size = 13.sp) }
        val nameFocus = remember { FocusRequester() }
        Field(tr("Name")) { TextBox(f.str("name"), { set("name", it) }, focusRequester = nameFocus) }
        if (exercise == null || v.note != null) LaunchedEffect(Unit) { runCatching { nameFocus.requestFocus() } }
        Field(tr("Attributes")) { AttributesEditor(f.pairs("attributes")) { set("attributes", it) } }

        H3(tr("Fields"))
        Muted(tr("What each set records: reps, kg, s…"), size = 13.sp)
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (fields.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(tr("name"), Modifier.weight(1f).padding(start = 12.dp), color = C.muted, fontSize = 12.sp)
                Text(tr("unit"), Modifier.width(92.dp).padding(start = 12.dp), color = C.muted, fontSize = 12.sp)
                Box(Modifier.width(34.dp))
            }
            fields.forEachIndexed { i, x ->
                val key = x.str("key")
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    TextBox(x.str("name"), { form = f.withAt("fields", i, js("name" to it)) }, Modifier.weight(1f), placeholder = tr("reps"), capitalize = false,
                        contentPadding = small, textStyle = smallText, focusRequester = requesters.getOrPut(key) { FocusRequester() })
                    TextBox(x.str("unit"), { form = f.withAt("fields", i, js("unit" to it)) }, Modifier.width(92.dp), placeholder = tr("unit"), capitalize = false,
                        contentPadding = small, textStyle = smallText)
                    RemoveButton { set("fields", fields.filterIndexed { j, _ -> j != i }) }
                }
            }
            LinkButton(tr("+ field"), {
                val k = newKey()
                set("fields", fields + js("key" to k, "name" to "", "unit" to ""))
                focusKey = k
            })
        }

        Field(tr("Effort")) {
            SelectBox(v.efforts.firstOrNull { it.value == f.str("effort") }?.label ?: "", v.efforts, f.str("effort"), { set("effort", it) }, searchable = false)
        }

        H3(tr("Formulas"))
        Muted(v.formulasHelp, size = 13.sp)
        formulas.forEachIndexed { i, x ->
            val key = x.str("key")
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    TextBox(x.str("name"), { form = f.withAt("formulas", i, js("name" to it)) }, Modifier.weight(1f), placeholder = tr("name"), capitalize = false,
                        bg = C.bg, contentPadding = small, textStyle = smallText, focusRequester = requesters.getOrPut(key) { FocusRequester() })
                    TextBox(x.str("unit"), { form = f.withAt("formulas", i, js("unit" to it)) }, Modifier.width(92.dp), placeholder = tr("unit"), capitalize = false,
                        bg = C.bg, contentPadding = small, textStyle = smallText)
                    RemoveButton { set("formulas", formulas.filterIndexed { j, _ -> j != i }) }
                }
                TextBox(x.str("formula"), { form = f.withAt("formulas", i, js("formula" to it)) }, placeholder = "{distance} / {time} * 60", plain = true,
                    bg = C.bg, contentPadding = small, textStyle = mono)
                Problem(v.problems.getOrNull(i))
            }
        }
        AddRow(tr("+ formula"), {
            val k = newKey()
            set("formulas", formulas + js("key" to k, "name" to "", "unit" to "", "formula" to ""))
            focusKey = k
        })

        SheetActions(tr("Save"), { save() }, onClose, onDelete = if (exercise == null || !v.canDelete) null else ({
            scope.launch {
                val q = runCatching { (core.call("deleteExerciseQuestion", exercise) as JsonPrimitive).content }.getOrNull() ?: return@launch
                ask = Asking(q, tr("Delete")) { scope.launch { runCatching { core.call("deleteExercise", exercise) }; onClose() } }
            }
        }))
    }
    // "+ field", "+ formula": the cursor goes to the new row's name.
    LaunchedEffect(focusKey, fields.size, formulas.size) {
        val k = focusKey ?: return@LaunchedEffect
        requesters[k]?.let { runCatching { it.requestFocus() }; focusKey = null }
    }
    ask?.Show { ask = null }
}

// --- Exercise targets ---------------------------------------------------------------------------------------------

/** The exercise tracker's targets (ExerciseTargets.jsx): latest first; the active one shows which checks hold now. */
@Composable
fun ExerciseTargetsScreen(view: ExTargetsView?, core: Core, editing: JsonObject?, onEdit: (JsonObject?) -> Unit) {
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    Box(Modifier.fillMaxSize()) {
        ScreenFrame(tr("Exercise targets"), view?.user, onBack = core::back) {
            if (view == null) return@ScreenFrame
            AddRow(tr("+ add target"), { onEdit(view.new.stamped("validFrom")) })
            for (r in view.rows) ListCard({ onEdit(r.target) }, onDelete = {
                ask = Asking(tr("Delete this target?"), tr("Delete")) { scope.launch { runCatching { core.call("deleteExTarget", r.target["id"] ?: JsonNull) } } }
            }) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text(r.from, color = C.text)
                    r.tag?.let { Tag(r.tagText ?: it, if (it == "active") C.kcal else C.muted) }
                }
                r.until?.let { Text(it, color = C.muted) }
                for (b in r.blocks) Column(Modifier.padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(b.label, color = C.text)
                    for (c in b.checks) Text(buildAnnotatedString {
                        when (c.met) {
                            "ok" -> withStyle(SpanStyle(color = C.kcal)) { append("✓ ") }
                            "no" -> withStyle(SpanStyle(color = C.prot)) { append("✗ ") }
                            "broken" -> withStyle(SpanStyle(color = C.warn)) { append("⚠ ") }
                        }
                        withStyle(SpanStyle(fontFamily = FontFamily.Monospace, fontSize = 13.sp)) { append(c.formula) }
                        withStyle(SpanStyle(color = C.muted)) { append(" · ${c.window}") }
                    }, color = C.text, fontSize = 14.sp)
                }
            }
        }
        if (editing != null && view != null) ExTargetEditor(core, editing, view.help) { onEdit(null) }
    }
    ask?.Show { ask = null }
}

/** A target (ExerciseTargets.jsx TargetEditor): valid from, then per exercise its checks, each with its window. */
@Composable
private fun ExTargetEditor(core: Core, target: JsonObject, help: String, onClose: () -> Unit) {
    var view by remember(target) { mutableStateOf<ExTargetEditorView?>(null) }
    var validFrom by remember(target) { mutableStateOf("") }
    var blocks by remember(target) { mutableStateOf<List<JsonObject>?>(null) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    val ser = ExTargetEditorView.serializer()
    LaunchedEffect(target) {
        try {
            val v = core.get(ser, "exTargetEditor", js("target" to target))
            view = v; validFrom = v.validFrom; blocks = v.blocks
        } catch (e: CancellationException) { throw e } catch (e: Exception) { ask = Asking(e.message ?: tr("Couldn't open it.")) }
    }
    LaunchedEffect(blocks) {
        val b = blocks ?: return@LaunchedEffect
        if (view?.blocks == b) return@LaunchedEffect
        try { core.get(ser, "exTargetEditor", js("target" to target, "blocks" to b)).let { if (blocks == b) view = it } } catch (e: CancellationException) { throw e } catch (_: Exception) {}
    }
    val v = view
    val bs = blocks
    if (v == null || bs == null) { ask?.Show { ask = null; onClose() }; return }
    fun setBlock(i: Int, patch: JsonObject) { blocks = bs.mapIndexed { j, b -> if (j == i) JsonObject(b + patch) else b } }
    fun setChecks(i: Int, checks: List<JsonObject>) = setBlock(i, js("checks" to checks))
    fun save() = scope.launch {
        val r = runCatching { core.get(SaveReply.serializer(), "saveExTarget", target, JsonPrimitive(validFrom), app.shittracker.jsOf(bs)) }
            .getOrElse { SaveReply(alert = tr("Couldn't save: {error}", "error" to it.message)) }
        if (r.alert != null) ask = Asking(r.alert) else onClose()
    }
    SheetOverlay(onClose) {
        SheetTitle(v.title)
        Field(tr("Valid from")) { DateTimeBox(validFrom) { validFrom = it } }
        Muted(help, size = 13.sp)
        bs.forEachIndexed { i, b ->
            val checks = b.objects("checks")
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    val id = b.str("exerciseId")
                    SelectBox(v.exercises.firstOrNull { it.value == id }?.label ?: tr("Pick an exercise"), v.exercises, id,
                        { setBlock(i, js("exerciseId" to it)) }, Modifier.weight(1f), bg = C.bg)
                    RemoveButton { blocks = bs.filterIndexed { j, _ -> j != i } }
                }
                checks.forEachIndexed { k, c ->
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            TextBox(c.str("formula"), { t -> setChecks(i, checks.mapIndexed { m, x -> if (m == k) x.with("formula", t) else x }) }, Modifier.weight(1f),
                                placeholder = "sum({reps}) >= 100", plain = true, bg = C.bg, contentPadding = small, textStyle = mono)
                            RemoveButton { setChecks(i, checks.filterIndexed { m, _ -> m != k }) }
                        }
                        Segmented(v.windows.map { it.label }, v.windows.indexOfFirst { it.value == c.str("window") },
                            { w -> setChecks(i, checks.mapIndexed { m, x -> if (m == k) x.with("window", v.windows[w].value) else x }) })
                        Problem(v.problems.getOrNull(i)?.getOrNull(k))
                    }
                }
                LinkButton(tr("+ check"), { setChecks(i, checks + js("formula" to "", "window" to "day")) })
            }
        }
        AddRow(tr("+ exercise"), { blocks = bs + js("exerciseId" to "", "checks" to listOf(js("formula" to "", "window" to "day"))) })
        SheetActions(tr("Save"), { save() }, onClose, onDelete = if (v.isNew) null else ({
            ask = Asking(tr("Delete this target?"), tr("Delete")) { scope.launch { runCatching { core.call("deleteExTarget", target["id"] ?: JsonNull) }; onClose() } }
        }))
    }
    ask?.Show { ask = null }
}
