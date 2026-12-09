package app.shittracker.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.shittracker.Core
import app.shittracker.SaveReply
import app.shittracker.SessionEditorView
import app.shittracker.SessionForm
import app.shittracker.SessionsView
import app.shittracker.bridgeJson
import app.shittracker.get
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject

// Sessions, native: a port of app/src/screens/Sessions.jsx (data and saving: core.js sessions, sessionEditor,
// saveSession, deleteSession). Newest first; tapping one edits it; 🗑 deletes it, its sets staying.

@Composable
fun SessionsScreen(view: SessionsView?, core: Core, editing: JsonObject?, onEdit: (JsonObject?) -> Unit) {
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    Box(Modifier.fillMaxSize()) {
        ScreenFrame(tr("Sessions"), view?.user, onBack = core::back) {
            if (view == null) return@ScreenFrame
            AddRow(tr("+ add session"), { onEdit(view.open()) })
            for (r in view.rows) ListCard({ onEdit(r.session) }, onDelete = {
                ask = Asking(r.deleteText, tr("Delete")) { scope.launch { runCatching { core.call("deleteSession", r.session["id"] ?: JsonNull) } } }
            }) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(r.name, Modifier.weight(1f), color = C.text, fontSize = 16.sp)
                    if (r.running) Tag(tr("running"), C.kcal)
                }
                Muted(r.line, size = 13.sp)
            }
        }
        if (editing != null) SessionEditor(core, editing, view?.rows?.firstOrNull { it.session["id"] == editing["id"] }?.deleteText) { onEdit(null) }
    }
    ask?.Show { ask = null }
}

/** Sessions.jsx SessionEditor: name, start, end (blank: running, "TBD"), effort (session RPE 0–10, optional). */
@Composable
private fun SessionEditor(core: Core, session: JsonObject, deleteText: String?, onClose: () -> Unit) {
    var view by remember(session) { mutableStateOf<SessionEditorView?>(null) }
    var form by remember(session) { mutableStateOf(SessionForm()) }
    var ask by remember { mutableStateOf<Asking?>(null) }
    val scope = rememberCoroutineScope()
    val focus = remember { FocusRequester() }
    val effortFocus = remember { FocusRequester() }
    LaunchedEffect(session) {
        try {
            val v = core.get(SessionEditorView.serializer(), "sessionEditor", session)
            form = v.form; view = v
        } catch (e: CancellationException) { throw e } catch (e: Exception) { ask = Asking(e.message ?: tr("Couldn't open it.")) }
    }
    val v = view
    if (v == null) { ask?.Show { ask = null; onClose() }; return }
    fun save() = scope.launch {
        val r = runCatching { core.get(SaveReply.serializer(), "saveSession", session, bridgeJson.encodeToJsonElement(SessionForm.serializer(), form)) }
            .getOrElse { SaveReply(alert = tr("Couldn't save: {error}", "error" to it.message)) }
        if (r.alert != null) ask = Asking(r.alert) else onClose()
    }
    SheetOverlay(onClose) {
        SheetTitle(v.title)
        Field(tr("Name")) { TextBox(form.name, { form = form.copy(name = it) }, placeholder = tr("Push day, legs…"), focusRequester = focus, onDone = { save() }) }
        Field(tr("Start time")) { DateTimeBox(form.start) { form = form.copy(start = it) } }
        Field(tr("End time")) { DateTimeBox(form.end, blank = tr("TBD")) { form = form.copy(end = it) } }
        Field(tr("Effort (RPE 0–10)")) {
            TextBox(form.effort, { form = form.copy(effort = it) }, placeholder = tr("how hard it was"), decimal = true,
                focusRequester = effortFocus, onDone = { save() })
        }
        SheetActions(tr("Save"), { save() }, onClose, onDelete = if (v.isNew) null else ({
            ask = Asking(deleteText ?: tr("Delete"), tr("Delete")) {
                scope.launch { runCatching { core.call("deleteSession", session["id"] ?: JsonNull) }; onClose() }
            }
        }))
    }
    LaunchedEffect(v.isNew, v.ending) {
        if (v.isNew) runCatching { focus.requestFocus() } else if (v.ending) runCatching { effortFocus.requestFocus() }
    }
    ask?.Show { ask = null }
}
