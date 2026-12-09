package app.shittracker

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import app.shittracker.ui.BackupScreen
import app.shittracker.ui.BodyScreen
import app.shittracker.ui.BucketScreen
import app.shittracker.ui.PeopleScreen
import app.shittracker.ui.PersonScreen
import app.shittracker.ui.BreakdownScreen
import app.shittracker.ui.C
import app.shittracker.ui.ConfigScreen
import app.shittracker.ui.ConsumptionInfoScreen
import app.shittracker.ui.ConsumptionStash
import app.shittracker.ui.ConsumptionsScreen
import app.shittracker.ui.HomeActions
import app.shittracker.ui.ExerciseTargetsScreen
import app.shittracker.ui.ExercisesScreen
import app.shittracker.ui.ExploreScreen
import app.shittracker.ui.SetsScreen
import app.shittracker.ui.SessionsScreen
import app.shittracker.ui.ExternalScreen
import app.shittracker.ui.FoodScreen
import app.shittracker.ui.FoodsScreen
import app.shittracker.ui.GraphsScreen
import app.shittracker.ui.HomeScreen
import app.shittracker.ui.I18n
import app.shittracker.ui.NotesScreen
import app.shittracker.ui.PicturePicker
import app.shittracker.ui.TargetsScreen
import app.shittracker.ui.UsersScreen
import app.shittracker.ui.newBodyEntry
import app.shittracker.ui.tr
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * The web app (always there, running) and over it the native screen of the current route, if it has one; a route
 * without one is the web app's screen, drawn by the WebView itself.
 */
@Composable
fun App(activity: MainActivity) {
    val engine = activity.engine
    val route by engine.route.collectAsState()
    val r = remember(route) { Route.parse(route) }
    val parts = r.path.split('/').filter { it.isNotEmpty() }
    // The device's language (i18n.js), for every native text drawn with tr(); the last one first, while the web app starts.
    val language = watchView(activity, "language", emptyList(), LanguageView.serializer())
    LaunchedEffect(language) { language?.let { I18n.strings = it.strings; I18n.label = it.label } }
    // Android 15 draws apps edge to edge: everything is kept clear of the status and navigation bars, the camera
    // cutout and the keyboard (which no longer resizes the window by itself), web screens included.
    Box(Modifier.fillMaxSize().background(C.bg).safeDrawingPadding()) {
        AndroidView({ engine.webView }, Modifier.fillMaxSize())
        when {
            r.path == "/" -> HomeRoute(activity, r)
            parts == listOf("consumptions") -> ConsumptionsRoute(activity, route, r)
            parts == listOf("notes") -> NotesRoute(activity, r)
            parts == listOf("foods") -> FoodsRoute(activity)
            parts == listOf("targets") -> TargetsRoute(activity, r)
            parts == listOf("sets") -> SetsRoute(activity, r)
            parts == listOf("exercises") -> ExercisesRoute(activity, r)
            parts == listOf("exercise-targets") -> ExTargetsRoute(activity, r)
            parts == listOf("sessions") -> SessionsRoute(activity, r)
            parts == listOf("body") -> BodyRoute(activity, r)
            parts.size == 2 && parts[0] == "bucket" -> key(parts[1]) {
                BucketScreen(watchView(activity, "bucketScreen", listOf(JsonPrimitive(parts[1])), BucketView.serializer()), engine)
            }
            parts == listOf("people") -> PeopleScreen(watchView(activity, "moneyPeople", emptyList(), PeopleView.serializer()), engine)
            parts == listOf("person") -> key(route) { PersonScreen(engine, r.query["key"] ?: "", r.query["name"] ?: "") }
            parts == listOf("users") -> UsersScreen(watchView(activity, "users", emptyList(), UsersView.serializer()), engine)
            parts == listOf("config") -> ConfigScreen(engine)
            parts.size == 2 && parts[0] == "explore" -> ExploreScreen(engine, parts[1])
            parts == listOf("backup") -> {
                val sync by engine.sync.collectAsState()
                BackupScreen(engine, sync, r.query["secret"])
            }
            parts == listOf("graphs") -> {
                val query = r.args()
                // Sliding through the days changes the route at every column: the last graphs stay until the next come.
                var last by remember { mutableStateOf<GraphsView?>(null) }
                val view = watchView(activity, "graphs", listOf(query), GraphsView.serializer(), snapshot = r.query.isEmpty())
                if (view != null) last = view
                GraphsScreen(view ?: last, engine, query)
            }
            // A new screen per nutrient and window (as Breakdown.jsx's key): scrolled to the top, nothing ticked.
            parts.size == 2 && parts[0] == "breakdown" -> key(parts[1], r.query["from"], r.query["to"]) {
                val query = r.args()
                BreakdownScreen(watchView(activity, "breakdown", listOf(JsonPrimitive(parts[1]), query), BreakdownView.serializer(), snapshot = false), engine, parts[1], query)
            }
            parts == listOf("foods", "external") -> ExternalScreen(engine, r.query["q"] ?: "")
            parts.size == 2 && parts[0] == "foods" -> FoodScreen(
                engine, parts[1], route, r.query["tab"] == "info", r.query["nutrient"], r.query["in"]?.toIntOrNull(), r.query["name"], r.query["log"],
                forLog = r.query["for"] == "consumption",
            )
            parts.size == 2 && parts[0] == "consumptions" -> {
                val view = watchView(activity, "consumptionInfo", listOf(JsonPrimitive(parts[1]), jsOf(r.query["nutrient"])), ConsumptionInfoView.serializer())
                ConsumptionInfoScreen(parts[1], route, view, engine)
            }
        }
    }
}

/** The route's query as core.js views take it. */
private fun Route.args() = JsonObject(query.mapValues { JsonPrimitive(it.value) })

/**
 * core.js view `name`, kept current (a watch): null until it first comes. With `snapshot`, the last one shown for these
 * args, from the previous run, comes first, drawn at once while the web app starts.
 */
@Composable
fun <T> watchView(activity: MainActivity, name: String, args: List<JsonElement>, ser: KSerializer<T>, snapshot: Boolean = true): T? {
    val key = "$name?${args.joinToString("&")}"
    val initial = remember(key) {
        if (!snapshot) null else Snapshots.load(activity, key)?.let { text ->
            runCatching { bridgeJson.decodeFromJsonElement(ser, bridgeJson.parseToJsonElement(text).forSnapshot()) }.getOrNull()
        }
    }
    val flow = remember(key) {
        activity.engine.watch(name, *args.toTypedArray())
            .onEach { if (snapshot) Snapshots.save(activity, key, it.forSnapshot()) }
            .map { bridgeJson.decodeFromJsonElement(ser, it) }
            .catch { activity.toast(tr("Couldn't show this: {error}", "error" to it.message)) }
    }
    val view by flow.collectAsState(initial)
    return view
}

@Composable
private fun HomeRoute(activity: MainActivity, r: Route) {
    val engine = activity.engine
    val view = watchView(activity, "home", listOf(r.args()), HomeView.serializer())
    val sync by engine.sync.collectAsState()
    val importing by activity.importing.collectAsState()
    val actions = remember(engine) {
        object : HomeActions {
            override fun go(path: String) = engine.go(path)
            override fun replace(path: String) = engine.replace(path)
            override fun export() { activity.export() }
            override fun pickImport() = activity.pickImport()
            override suspend fun importFile(text: String, merge: Boolean) { engine.call("importFile", JsonPrimitive(text), JsonPrimitive(merge)) }
            override fun nextLanguage() { activity.lifecycleScope.launch { runCatching { engine.call("nextLanguage") } } }
            override fun setTracker(key: String) { activity.lifecycleScope.launch { runCatching { engine.call("setTracker", JsonPrimitive(key)) } } }
            override val core: Core get() = engine
            override suspend fun backupOn() = (engine.call("backupOn") as? JsonPrimitive)?.content == "true"
            override suspend fun pieScene(n: Int, k: Float) =
                runCatching { engine.get(PieScene.serializer().nullable, "pieScene", JsonPrimitive(n), JsonPrimitive(k)) }.getOrNull()
            override suspend fun pieReadout(kcal: Double) =
                runCatching { engine.get(PieText.serializer().nullable, "pieReadout", JsonPrimitive(kcal)) }.getOrNull()
        }
    }
    HomeScreen(view, sync, actions, importing) { activity.importing.value = null }
}

@Composable
private fun ConsumptionsRoute(activity: MainActivity, route: String, r: Route) {
    val engine = activity.engine
    val day = r.query["day"]
    val view = watchView(activity, "consumptions", listOf(js("day" to day)), ConsumptionsView.serializer())
    // Back from "+ register food": the editor as it was.
    var editing by remember { mutableStateOf(ConsumptionStash.take(route)) }
    // Opened with ?new (the homescreen's +): straight into a new consumption, once; the flag leaves the route so
    // closing the editor or going back doesn't bring it back.
    val adding = "new" in r.query
    LaunchedEffect(adding) {
        if (!adding) return@LaunchedEffect
        editing = js("day" to day)
        engine.replace("/consumptions${if (day != null) "?day=$day" else ""}")
    }
    ConsumptionsScreen(view, engine, route, editing) { editing = it }
}

@Composable
private fun FoodsRoute(activity: MainActivity) {
    var query by remember { mutableStateOf("") }
    // The last list is drawn at once only for no search (what opening the screen shows).
    val view = watchView(activity, "foods", listOf(JsonPrimitive(query)), FoodsView.serializer(), snapshot = query.isEmpty())
    FoodsScreen(view, query, { query = it }, activity.engine)
}

@Composable
private fun NotesRoute(activity: MainActivity, r: Route) {
    val engine = activity.engine
    // Each tracker its own notes (?tracker=exercise; food's without it).
    val tracker = r.query["tracker"] ?: "food"
    val view = watchView(activity, "notes", listOf(JsonPrimitive(tracker)), NotesView.serializer())
    var editing by remember { mutableStateOf<JsonObject?>(null) }
    // ?new (the homescreen's +): straight into a new note, once.
    val adding = "new" in r.query
    LaunchedEffect(adding, view != null) {
        if (!adding || view == null) return@LaunchedEffect
        editing = view.new
        engine.replace(if (tracker == "food") "/notes" else "/notes?tracker=$tracker")
    }
    NotesScreen(view, engine, PicturePicker(activity::pickPictures), editing) { editing = it }
}

@Composable
private fun TargetsRoute(activity: MainActivity, r: Route) {
    val view = watchView(activity, "targets", emptyList(), TargetsView.serializer())
    var editing by remember { mutableStateOf<JsonObject?>(null) }
    // ?new (the homescreen's +): straight into a new target (from now, with the latest one's values), once.
    val adding = "new" in r.query
    LaunchedEffect(adding, view != null) {
        if (!adding || view == null) return@LaunchedEffect
        editing = view.new.stamped("validFrom")
        activity.engine.replace("/targets")
    }
    TargetsScreen(view, activity.engine, editing) { editing = it }
}

@Composable
private fun BodyRoute(activity: MainActivity, r: Route) {
    val view = watchView(activity, "body", emptyList(), BodyView.serializer())
    var editing by remember { mutableStateOf<JsonObject?>(null) }
    // ?new (the homescreen's +): straight into new measurements, once.
    val adding = "new" in r.query
    LaunchedEffect(adding, view != null) {
        if (!adding || view == null) return@LaunchedEffect
        editing = newBodyEntry(view)
        activity.engine.replace("/body")
    }
    BodyScreen(view, activity.engine, editing) { editing = it }
}

@Composable
private fun SetsRoute(activity: MainActivity, r: Route) {
    val day = r.query["day"]
    val view = watchView(activity, "sets", listOf(js("day" to day, "exercise" to r.query["exercise"])), SetsView.serializer())
    var editing by remember { mutableStateOf<JsonObject?>(null) }
    // ?new (the homescreen's +): straight into a new set, once; the flag leaves the route.
    val adding = "new" in r.query
    LaunchedEffect(adding, view != null) {
        if (!adding || view == null) return@LaunchedEffect
        editing = view.newSet()
        activity.engine.replace("/sets${if (day != null) "?day=$day" else ""}")
    }
    SetsScreen(view, activity.engine, editing) { editing = it }
}

@Composable
private fun ExercisesRoute(activity: MainActivity, r: Route) {
    var query by remember { mutableStateOf("") }
    val view = watchView(activity, "exercises", listOf(JsonPrimitive(query)), ExercisesView.serializer(), snapshot = query.isEmpty())
    var editing by remember { mutableStateOf<JsonObject?>(null) }
    // ?new: straight into a new exercise ({}), once.
    val adding = "new" in r.query
    LaunchedEffect(adding) {
        if (!adding) return@LaunchedEffect
        editing = JsonObject(emptyMap())
        activity.engine.replace("/exercises")
    }
    ExercisesScreen(view, query, { query = it }, activity.engine, editing) { editing = it }
}

@Composable
private fun SessionsRoute(activity: MainActivity, r: Route) {
    val view = watchView(activity, "sessions", emptyList(), SessionsView.serializer())
    var editing by remember { mutableStateOf<JsonObject?>(null) }
    // ?new (the homescreen's +): straight into a new session, or the running one ending now; once.
    val adding = "new" in r.query
    LaunchedEffect(adding, view != null) {
        if (!adding || view == null) return@LaunchedEffect
        editing = view.open()
        activity.engine.replace("/sessions")
    }
    SessionsScreen(view, activity.engine, editing) { editing = it }
}

@Composable
private fun ExTargetsRoute(activity: MainActivity, r: Route) {
    val view = watchView(activity, "exTargets", emptyList(), ExTargetsView.serializer())
    var editing by remember { mutableStateOf<JsonObject?>(null) }
    // ?new: straight into a new target (from now, with the latest one's checks), once.
    val adding = "new" in r.query
    LaunchedEffect(adding, view != null) {
        if (!adding || view == null) return@LaunchedEffect
        editing = view.new.stamped("validFrom")
        activity.engine.replace("/exercise-targets")
    }
    ExerciseTargetsScreen(view, activity.engine, editing) { editing = it }
}

/**
 * A view as kept for the next start: Money's, with a password (`hasLock`), only locked, so the start shows none of it
 * before core.js says whether it's open (it never is, then).
 */
private fun JsonElement.forSnapshot(): JsonElement {
    val o = this as? JsonObject ?: return this
    val shut = JsonObject(mapOf("locked" to JsonPrimitive(true), "hasLock" to JsonPrimitive(true)))
    fun JsonObject.locks() = (this["hasLock"] as? JsonPrimitive)?.content == "true"
    if (o.locks()) return JsonObject(shut + listOfNotNull(o["id"]?.let { "id" to it }))
    // Money's homescreen from before 0.2.19 says nothing of a password: as if it had one.
    val money = o["money"] as? JsonObject
    if (money != null && (money.locks() || "hasLock" !in money)) return JsonObject(o + ("money" to shut))
    return this
}

/** The last view of each native screen, kept between runs so the app shows something at once. */
object Snapshots {
    private fun prefs(c: Context) = c.getSharedPreferences("snapshots", Context.MODE_PRIVATE)
    fun load(c: Context, key: String): String? = prefs(c).getString(key, null)
    fun save(c: Context, key: String, value: JsonElement) = prefs(c).edit().putString(key, value.toString()).apply()
}
