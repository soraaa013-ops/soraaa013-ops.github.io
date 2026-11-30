import io.github.psd2live.format.compile.*
import io.github.psd2live.format.model.*
import io.github.psd2live.targets.cubism.Moc3Target
import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO
import kotlin.math.*

// Coordinates are on the registered 520 × 920 portrait. The fingertip, eyes and
// elbow belong to the same drawing so a sleeve keeps its folds at every angle.
data class Point(val x: Int, val y: Int)
data class Drawing(
    val name: String, val hand: Point, val elbow: Point,
    val leftEye: Point, val rightEye: Point
)

val drawings = listOf(
    Drawing("guard",  Point(149,125), Point(57,353),  Point(246,251), Point(335,241)),
    Drawing("temple", Point(186,196), Point(68,382),  Point(247,249), Point(337,237)),
    Drawing("cheek",  Point(191,257), Point(116,523), Point(247,249), Point(337,237)),
    Drawing("lift",   Point(223,333), Point(114,550), Point(247,249), Point(337,237)),
    Drawing("collar", Point(258,393), Point(71,553),  Point(247,249), Point(337,237)),
    Drawing("offer",  Point(260,414), Point(141,491), Point(247,249), Point(337,237)),
    Drawing("touch",  Point(249,397), Point(156,455), Point(247,249), Point(337,237))
)
val axes = listOf("Travel", "Breath", "Chin", "HairFollow", "Gaze", "Blink", "Smile", "Brows", "AimX", "AimY")
const val atlasSize = 2048
const val tileWidth = 496
const val tileHeight = 878

fun main(args: Array<String>) {
    val source = Path.of(args[0]).let { if (Files.isDirectory(it)) it else it.parent }
    val atlas = BufferedImage(atlasSize, atlasSize, BufferedImage.TYPE_INT_ARGB)
    val graphics = atlas.createGraphics()
    graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC)
    val meshes = drawings.mapIndexed { index, cel ->
        val image = ImageIO.read(source.resolve("${cel.name}.png").toFile())
        require(image.width == 520 && image.height == 920)
        val tx = index % 4 * 512 + 8
        val ty = index / 4 * 1024 + 8
        graphics.drawImage(image, tx, ty, tileWidth, tileHeight, null)
        val xs = ((0..520 step 20) + listOf(235,248,332,347)).distinct().sorted()
        val ys = ((0..520 step 22) + (520..920 step 40) + (215..274 step 5) + 920).distinct().sorted()
        val points = ys.flatMap { y -> xs.map { x -> Point(x, y) } }
        fun values(f: (Point) -> Pair<Double, Double>) = Floats.wrap(
            points.flatMap { p -> f(p).let { listOf(it.first.toFloat(), it.second.toFloat()) } }.toFloatArray()
        )
        val indices = mutableListOf<Int>()
        for (j in 0 until ys.lastIndex) for (i in 0 until xs.lastIndex) {
            val k = j * xs.size + i
            indices += listOf(k, k+1, k+xs.size, k+xs.size, k+1, k+xs.size+1)
        }
        val geometry = MeshGeometry(
            values { it.x.toDouble() to it.y.toDouble() },
            values { (tx + it.x*tileWidth/520.0)/atlasSize to (ty + it.y*tileHeight/920.0)/atlasSize },
            Ints.wrap(indices.toIntArray())
        )
        fun delta(p: Point, axis: String, sign: Int): Pair<Double, Double> {
            fun weight(cx: Int, cy: Int, rx: Int, ry: Int) =
                exp(-((p.x-cx)/rx.toDouble()).pow(2) - ((p.y-cy)/ry.toDouble()).pow(2))
            val face = weight(292, 226, 100, 120)
            val hand = weight(cel.hand.x, cel.hand.y, 66, 77)
            val elbow = weight(cel.elbow.x, cel.elbow.y, 66, 80)
            val hair = weight(83, 348, 58, 122)
            val depth = if (cel.name == "touch") 1.0 else if (cel.name == "offer") .5 else 0.0
            val d = when (axis) {
                "Travel" -> {
                    val next = drawings[(index+sign).coerceIn(drawings.indices)]
                    fun toward(to: Int, from: Int) = ((to-from)*.32).coerceIn(-18.0,18.0)
                    val safe = 1 - .96*face
                    return (toward(next.hand.x,cel.hand.x)*hand + toward(next.elbow.x,cel.elbow.x)*elbow)*safe to
                           (toward(next.hand.y,cel.hand.y)*hand + toward(next.elbow.y,cel.elbow.y)*elbow)*safe
                }
                "Breath" -> 0.0 to -3.4*weight(269, 340, 260, 230)
                "Chin" -> 1.3*face to 5.5*face
                "HairFollow" -> -3.6*hair to 7.2*hair
                "Smile" -> 1.5*weight(298,293,21,12) to -3.6*weight(302,293,23,12)
                "Brows" -> 0.0 to -2.5*(weight(cel.leftEye.x,cel.leftEye.y-19,24,8) +
                                       weight(cel.rightEye.x,cel.rightEye.y-19,24,8))
                "AimX" -> 8*hand*depth to 0.0
                "AimY" -> 0.0 to 10*hand*depth
                else -> {
                    var x = 0.0
                    var y = 0.0
                    for (eye in listOf(cel.leftEye,cel.rightEye)) {
                        val w = weight(eye.x,eye.y,22,18)
                        if (axis == "Blink") y += (eye.y+3-p.y)*w*.70
                        else x += 3.9*w
                    }
                    x to y
                }
            }
            return d.first*sign to d.second*sign
        }
        val z = 500f + index
        val localAxes = if (index >= 5) axes else axes - setOf("AimX", "AimY")
        val shapes = localAxes.map { axis ->
            fun shape(sign: Int) = MeshShape(values { delta(it,axis,sign) }, z, if (index==4) 1f else 0f, Rgb.White, Rgb.Black)
            BlendBinding(axis, Floats.values(-1f,0f,1f), 1, listOf(shape(-1),null,shape(1)))
        }
        val opacity = KeyGrid(listOf(KeyAxis("Drawing", Floats.wrap(drawings.indices.map { it.toFloat() }.toFloatArray()))),
            drawings.indices.map { i -> KeyCell<ChannelValue>(Ints.values(i), ChannelValue.Scalar(if (i==index) 1f else 0f)) })
        Mesh(cel.name, cel.name, parent=null, geometry=geometry, page=0, drawOrder=z, shapes=shapes,
            offsets=KeyGrid.single(MeshOffsets(Floats.wrap(FloatArray(points.size*2)))),
            channels=mapOf(Channel.OPACITY to opacity))
    }
    graphics.dispose()
    val bytes = ByteArrayOutputStream()
    ImageIO.write(atlas, "png", bytes)
    val part = Part("PartSora","Sora",meshes.map { ChildRef.MeshRef(it.id) })
    val params = listOf(Parameter("Drawing","Drawing",0f,6f,4f)) + axes.map { Parameter(it,it,-1f,1f,0f,blend=true) }
    val rig = RigIR(canvas=Canvas(520f,920f,260f,-460f), parameters=params,
        parameterTree=params.map { ParameterNode.Param(it.id) }, parts=listOf(part),
        rootChildren=listOf(ChildRef.PartRef(part.id)), meshes=meshes,
        renderRoot=RenderGroup(null,500,meshes.map { RenderMesh(it.id) }),
        textures=Textures(pages=listOf(TexturePage(atlasSize,atlasSize,Bytes.wrap(bytes.toByteArray()))),bindings=meshes.associate { it.id to 0 }))
    Compiler.export(Moc3Target,rig,ExportOptions("sora")) { relative,data ->
        val path = Path.of(args[1]).resolve(relative)
        Files.createDirectories(path.parent)
        Files.write(path,data)
    }
}
