package app.shittracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.animateScrollBy
import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.shittracker.Core
import app.shittracker.ExplorePicked
import app.shittracker.ExploreView
import app.shittracker.get
import app.shittracker.jsOf
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull

// Explore, native: a port of app/src/screens/Explore.jsx (ranking: app/src/explore.js; data: core.js explore,
// exploreFind, explorePicked). Fits the window: the list takes what the chart (at most 45%) and the switches (24%)
// leave. The search box scrolls the list to the best-ranked match, centred; Done picks it. The chart and the filters
// fold (remembered on the device): the chart open and the filters folded at first.

/** A boolean kept in the app's "ui" preferences, as the web's localStorage. */
@Composable
private fun rememberFold(key: String, initial: Boolean): Pair<Boolean, () -> Unit> {
    val prefs = LocalContext.current.getSharedPreferences("ui", Context.MODE_PRIVATE)
    var open by remember(key) { mutableStateOf(prefs.getBoolean(key, initial)) }
    return open to { open = !open; prefs.edit().putBoolean(key, open).apply() }
}

/** The fold's chevron: › folded, pointing down open. */
@Composable
private fun FoldChevron(open: Boolean) = Chevron(C.muted, 20.dp, if (open) 270f else 180f)

@Composable
fun ExploreScreen(core: Core, nutrient: String) {
    var off by remember(nutrient) { mutableStateOf(emptyList<String>()) }
    var loggedOnly by remember(nutrient) { mutableStateOf(false) }
    var query by remember(nutrient) { mutableStateOf("") }
    var pickedId by remember(nutrient) { mutableStateOf<String?>(null) }
    val view by produceState<ExploreView?>(null, nutrient, off, loggedOnly) {
        value = runCatching { core.get(ExploreView.serializer(), "explore", JsonPrimitive(nutrient), jsOf(off), JsonPrimitive(loggedOnly)) }.getOrNull() ?: value
    }
    val match by produceState(-1, view, query) {
        value = if (query.isBlank()) -1 else runCatching {
            (core.call("exploreFind", JsonPrimitive(nutrient), jsOf(off), JsonPrimitive(loggedOnly), JsonPrimitive(query)) as JsonPrimitive).intOrNull ?: -1
        }.getOrDefault(-1)
    }
    val rows = view?.rows.orEmpty()
    val picked = rows.firstOrNull { it.id == pickedId } ?: rows.firstOrNull()
    val top by produceState<ExplorePicked?>(null, picked?.id) {
        value = picked?.let { p -> runCatching { core.get(ExplorePicked.serializer().nullable, "explorePicked", JsonPrimitive(nutrient), JsonPrimitive(p.id)) }.getOrNull() }
    }
    val list = rememberLazyListState()
    val (chartOpen, toggleChart) = rememberFold("explore.chart", true)
    val (filtersOpen, toggleFilters) = rememberFold("explore.filters", false)
    LaunchedEffect(match) {
        if (match < 0) return@LaunchedEffect
        list.animateScrollToItem(match)
        val item = list.layoutInfo.visibleItemsInfo.firstOrNull { it.index == match } ?: return@LaunchedEffect
        list.animateScrollBy(-(list.layoutInfo.viewportSize.height / 2f - item.size / 2f))
    }
    Column(Modifier.fillMaxSize().background(C.bg)) {
        TopBar(view?.title ?: "", tr("Explore"), core::back)
        val v = view ?: return@Column
        if (v.unknown) { Muted(v.empty, Modifier.padding(16.dp)); return@Column }
        BoxWithConstraints(Modifier.weight(1f).padding(start = 16.dp, end = 16.dp, bottom = 12.dp)) {
            val h = maxHeight
            Column(Modifier.fillMaxSize()) {
                top?.let { t ->
                    Column(Modifier.heightIn(max = h * 0.45f).verticalScroll(rememberScrollState())) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Box(
                                Modifier.size(32.dp).clip(CircleShape).background(C.panel).clickable(role = Role.Button, onClick = toggleChart)
                                    .semantics { contentDescription = if (chartOpen) tr("Hide the chart") else tr("Show the chart") },
                                contentAlignment = Alignment.Center,
                            ) { FoldChevron(chartOpen) }
                            Text(buildAnnotatedString {
                                withStyle(SpanStyle(color = C.accent, fontWeight = FontWeight.Medium)) { append(t.label) }
                                withStyle(SpanStyle(color = C.muted)) { append(t.per) }
                            }, Modifier.weight(1f).clickable { core.go(t.link) }, color = C.text, textAlign = TextAlign.Center)
                        }
                        if (chartOpen) EnergyChart(t.chart)
                    }
                }
                TextBox(query, { query = it }, Modifier.padding(top = 12.dp), placeholder = tr("Find in the list"),
                    onDone = { if (match >= 0) pickedId = rows[match].id })
                if (query.isNotBlank() && match < 0) Muted(tr("Not in the list."), Modifier.padding(start = 4.dp, top = 6.dp), size = 13.sp)
                LazyColumn(Modifier.weight(1f).heightIn(min = 80.dp).padding(top = 12.dp), state = list, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    itemsIndexed(rows, key = { _, r -> r.id }) { i, r ->
                        val shape = RoundedCornerShape(22.dp)
                        Column(
                            Modifier.fillMaxWidth().clip(shape).background(if (i == match) C.panel2 else C.panel)
                                .let { if (r == picked) it.border(2.dp, C.accent, shape) else it }
                                .clickable { pickedId = r.id }.padding(horizontal = 18.dp, vertical = 14.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(r.label, Modifier.weight(1f), color = C.text, fontSize = 16.sp)
                                Text(buildAnnotatedString {
                                    append(r.value)
                                    withStyle(SpanStyle(fontSize = 13.sp, color = C.muted)) { append(" ${r.pm}") }
                                }, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                            }
                            Muted(r.text, size = 13.sp)
                        }
                    }
                    if (rows.isEmpty()) item { Muted(v.empty, Modifier.padding(8.dp)) }
                }
                Row(
                    Modifier.fillMaxWidth().padding(top = 12.dp).clip(RoundedCornerShape(16.dp)).background(C.panel)
                        .clickable(onClick = toggleFilters).padding(horizontal = 14.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FoldChevron(filtersOpen)
                    val on = v.dbs.filter { it.on }.joinToString(", ") { it.label.ifEmpty { it.name } }.ifEmpty { "–" }
                    Text("${tr("Databases")}: $on${if (loggedOnly) " · ${tr("Logged only")}" else ""}", color = C.muted, fontSize = 14.sp,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (filtersOpen) Row(Modifier.heightIn(max = h * 0.24f).padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SwitchBox(tr("Databases"), Modifier.weight(1f), v.dbs.map { it.label.ifEmpty { it.name } to it.on }) { label, on ->
                        val name = v.dbs.first { it.label.ifEmpty { it.name } == label }.name
                        off = if (on) off - name else off + name
                    }
                    SwitchBox(tr("Foods"), Modifier.weight(1f), listOf(tr("Logged only") to loggedOnly)) { _, on -> loggedOnly = on }
                }
            }
        }
    }
}

/** `.ex-bottom > section`: a panel, its muted title over small switches (scrolling if many). */
@Composable
private fun SwitchBox(title: String, modifier: Modifier, items: List<Pair<String, Boolean>>, onChange: (String, Boolean) -> Unit) {
    Column(modifier.clip(RoundedCornerShape(16.dp)).background(C.panel).padding(horizontal = 12.dp, vertical = 8.dp)) {
        Text(title, color = C.muted, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 4.dp))
        Column(Modifier.verticalScroll(rememberScrollState())) {
            for ((name, on) in items) Row(
                Modifier.fillMaxWidth().clickable { onChange(name, !on) }.padding(vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Switch(on, { onChange(name, it) }, Modifier.scale(0.7f).height(24.dp).width(40.dp), colors = SwitchDefaults.colors(checkedTrackColor = C.accent, checkedThumbColor = C.onAccent,
                    uncheckedTrackColor = C.line, uncheckedThumbColor = C.muted, uncheckedBorderColor = Color.Transparent))
                Text(name, color = C.text, fontSize = 15.sp)
            }
        }
    }
}
