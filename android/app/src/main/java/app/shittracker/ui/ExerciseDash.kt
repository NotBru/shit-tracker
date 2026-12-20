package app.shittracker.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.shittracker.Core
import app.shittracker.ExBest
import app.shittracker.ExCard
import app.shittracker.ExPart
import app.shittracker.ExTrend
import app.shittracker.ExerciseDashView
import app.shittracker.get
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.roundToInt

// The exercise tracker's dashboard, native: a port of app/src/screens/ExerciseDash.jsx (data: core.js home's
// `exercise`, exerciseTrend). A card per exercise done in the last 30 days, the most recent first.

@Composable
fun ExerciseDash(view: ExerciseDashView?, core: Core?) {
    if (view == null) return
    if (view.empty != null) {
        Text(view.empty, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 24.dp), color = C.muted, fontSize = 16.sp, textAlign = TextAlign.Center)
        return
    }
    val scope = rememberCoroutineScope()
    // Room at the bottom to scroll the last card clear of the + and ✎ buttons.
    Column(Modifier.padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 136.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // `.ex-compare-by`: what's compared, at the right.
        if (view.compares.isNotEmpty()) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End), verticalAlignment = Alignment.CenterVertically) {
            Text(view.compareTitle, color = C.muted, fontSize = 13.sp)
            Box(Modifier.width(150.dp)) {
                SelectBox(view.compareLabel, view.compares, view.compare, { by -> core?.let { c -> scope.launch { runCatching { c.call("setExerciseCompare", JsonPrimitive(by)) } } } }, searchable = false)
            }
        }
        for (card in view.cards) ExerciseCard(card, core)
    }
}

/** `.ex-card`: the exercise, its sessions compared (prev → last), and its trend, folded at first. */
@Composable
private fun ExerciseCard(e: ExCard, core: Core?) {
    var open by rememberSaveable(e.id) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(C.panel).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(e.label, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Muted(e.`when`, size = 13.sp)
        if (e.rows.isNotEmpty()) {
            Row(Modifier.fillMaxWidth()) {
                Text("", Modifier.weight(1.3f))
                for (h in if (e.single) listOf(tr("value")) else listOf(tr("average"), tr("std"))) Text(h, Modifier.weight(1f), color = C.muted, fontSize = 12.sp, textAlign = TextAlign.End)
            }
            for (r in e.rows) Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                Text(buildAnnotatedString {
                    append(r.label)
                    if (r.unit.isNotEmpty()) withStyle(SpanStyle(color = C.muted, fontSize = 12.sp)) { append(" ${r.unit}") }
                }, Modifier.weight(1.3f), color = C.text, fontSize = 14.sp)
                for (c in r.cells) Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) {
                    Text(buildAnnotatedString {
                        append("${c.prev} → ")
                        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(c.last) }
                    }, color = C.text, fontSize = 14.sp, maxLines = 1)
                    if (c.diff != null) Text(c.diff, color = C.muted, fontSize = 12.sp, lineHeight = 13.sp)
                }
            }
        }
        if (e.best.isNotEmpty()) BestSets(e.best)
        Row(Modifier.clip(Pill).clickable { open = !open }.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Chevron(C.accent, 16.dp, rotation = if (open) 270f else 180f)
            Text(tr("Trend"), color = C.accent, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
        }
        if (open && core != null) Trend(e, core)
    }
}

/** ExerciseDash.jsx BestSets: "Best set by", a row per field and formula: the previous session's set muted above the last's, ↑ ↓ =. */
@Composable
private fun BestSets(rows: List<ExBest>) {
    Column(Modifier.padding(top = 4.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Muted(tr("Best set by"), size = 13.sp)
        for (r in rows) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(r.label, Modifier.width(84.dp), color = C.text, fontSize = 14.sp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                r.prev?.let { Text(vectorText(it, bold = false), color = C.muted, fontSize = 14.sp) }
                Text(buildAnnotatedString {
                    append(vectorText(r.last, bold = true))
                    if (r.prev != null) withStyle(SpanStyle(fontSize = 12.sp, color = when (r.cmp) { "up" -> C.kcal; "down" -> C.prot; else -> C.muted })) {
                        append("  ${when (r.cmp) { "up" -> "↑"; "down" -> "↓"; else -> "=" }}")
                    }
                }, color = C.text, fontSize = 14.sp)
            }
        }
    }
}

/** A vector's parts joined by " · " (muted), its head bold in the last session's. */
private fun vectorText(parts: List<ExPart>, bold: Boolean) = buildAnnotatedString {
    parts.forEachIndexed { i, p ->
        if (i > 0) withStyle(SpanStyle(color = C.muted)) { append(" · ") }
        if (p.head && bold) withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(p.text) } else append(p.text)
    }
}

/** ExerciseDash.jsx Trend: an attribute (its picker), the span (a slider), the chart and its legend. */
@Composable
private fun Trend(e: ExCard, core: Core) {
    if (e.charted.isEmpty()) return Muted(tr("Nothing to chart."), size = 13.sp)
    var key by rememberSaveable(e.id) { mutableStateOf(e.preferred ?: e.charted.first().value) }
    var stop by rememberSaveable(e.id) { mutableStateOf(e.stop) }
    var trend by remember { mutableStateOf<ExTrend?>(null) }
    LaunchedEffect(key, stop, e) {
        try { trend = core.get(ExTrend.serializer(), "exerciseTrend", JsonPrimitive(e.id), JsonPrimitive(key), JsonPrimitive(stop)) }
        catch (x: CancellationException) { throw x } catch (_: Exception) {}
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (e.charted.size > 1) SelectBox(e.charted.firstOrNull { it.value == key }?.label ?: "", e.charted, key, { key = it }, searchable = false, bg = C.bg)
        val stops = trend?.stops ?: 27
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Slider(stop.toFloat(), { stop = it.roundToInt() }, Modifier.weight(1f), valueRange = 0f..(stops - 1).toFloat(), steps = (stops - 2).coerceAtLeast(0),
                colors = SliderDefaults.colors(thumbColor = C.accent, activeTrackColor = C.accent, inactiveTrackColor = C.line,
                    activeTickColor = Color.Transparent, inactiveTickColor = Color.Transparent))
            Text(trend?.span ?: "", Modifier.width(76.dp), color = C.muted, fontSize = 13.sp)
        }
        val t = trend ?: return@Column
        if (t.empty != null) Muted(t.empty, size = 13.sp) else TrendChart(t)
        if (!e.single) Text(buildAnnotatedString {
            withStyle(SpanStyle(color = C.text)) { append("━ ") }
            append(tr("average"))
            withStyle(SpanStyle(color = C.mustard)) { append("  ━ ") }
            append(tr("max"))
        }, color = C.muted, fontSize = 13.sp)
    }
}

/** ExerciseDash.jsx TrendChart: grid and ticks on the left, the first and last day below, avg and max with dots (`single`: one line). */
@Composable
private fun TrendChart(t: ExTrend) {
    val measurer = rememberTextMeasurer()
    val tick = TextStyle(color = C.muted, fontSize = 10.sp)
    Canvas(Modifier.fillMaxWidth().height(140.dp)) {
        val l = 36.dp.toPx(); val r = 8.dp.toPx(); val top = 8.dp.toPx(); val b = 18.dp.toPx()
        val w = size.width - l - r; val h = size.height - top - b
        fun x(v: Double) = (l + v * w).toFloat()
        fun y(v: Double) = (top + (1 - v) * h).toFloat()
        for (k in t.ticks) {
            drawLine(C.line, Offset(l, y(k.y)), Offset(size.width - r, y(k.y)), 1.dp.toPx())
            val m = measurer.measure(k.text, tick)
            drawText(m, topLeft = Offset(l - 4.dp.toPx() - m.size.width, y(k.y) - m.size.height / 2f))
        }
        val s = measurer.measure(t.start, tick)
        drawText(s, topLeft = Offset(l, size.height - s.size.height))
        val en = measurer.measure(t.end, tick)
        drawText(en, topLeft = Offset(size.width - r - en.size.width, size.height - en.size.height))
        val lines = listOf(C.text to { p: app.shittracker.ExPoint -> p.avg }, C.mustard to { p: app.shittracker.ExPoint -> p.max })
        for ((color, of) in if (t.single) lines.take(1) else lines) {
            if (t.points.size > 1) {
                val path = Path()
                t.points.forEachIndexed { i, p -> if (i == 0) path.moveTo(x(p.x), y(of(p))) else path.lineTo(x(p.x), y(of(p))) }
                drawPath(path, color, style = Stroke(width = 1.8.dp.toPx(), join = StrokeJoin.Round))
            }
            for (p in t.points) drawCircle(color, 2.6.dp.toPx(), Offset(x(p.x), y(of(p))))
        }
    }
}
