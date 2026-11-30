import io.github.psd2live.format.compile.*
import io.github.psd2live.format.model.*
import io.github.psd2live.targets.cubism.Moc3Target
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO
import kotlin.math.*

data class Layer(val id: String, val left: Int, val right: Int, val scale: Double, val dx: Double, val dy: Double, val axes: List<String>, val top: Int = 0, val bottom: Int = 887)

fun main(args: Array<String>) {
    val image = ImageIO.read(Path.of(args[0]).toFile())
    require(image.width == 1774 && image.height == 887)
    val atlas = BufferedImage(2048, 2048, BufferedImage.TYPE_INT_ARGB)
    atlas.createGraphics().also { it.drawImage(image, 0, 0, null); it.dispose() }
    val graphics = atlas.createGraphics()
    for ((index,name) in listOf("guard","reach").withIndex()) {
        val art = ImageIO.read(Path.of(args[0]).resolveSibling("$name.png").toFile())
        require(art.width == 520 && art.height == 920)
        graphics.drawImage(art, index*540, 1024, null)
    }
    graphics.dispose()
    val buffer = ByteArrayOutputStream()
    ImageIO.write(atlas, "png", buffer)
    val layers = listOf(
        Layer("Sleeves", 887, 1774, .69, -648.0, 279.0, listOf("Sleeve", "Breath")),
        Layer("Face", 0, 887, .45, 25.0, 20.0, listOf("Tilt", "Blink", "Ponytail", "Gaze", "Smile")),
        Layer("Guard", 0, 520, 1.0, 0.0, -1024.0, listOf("GuardHand"), 1024,1944),
        Layer("Reach", 540, 1060, 1.0, -540.0, -1024.0, listOf("TapHand"), 1024,1944)
    )
    val controls = layers.flatMap { it.axes }
    val meshes = layers.mapIndexed { order, layer ->
        val coords = mutableListOf<Float>()
        val uvs = mutableListOf<Float>()
        val indices = mutableListOf<Int>()
        val xs = ((layer.left..layer.right step 22) + layer.right).distinct()
        val ys = ((layer.top..layer.bottom step 18) + (408..512 step 5).filter { it in layer.top..layer.bottom } + layer.bottom).distinct().sorted()
        for (y in ys) for (x in xs) {
            coords += (x * layer.scale + layer.dx).toFloat()
            coords += (y * layer.scale + layer.dy).toFloat()
            uvs += x / 2048f
            uvs += y / 2048f
        }
        for (j in 0 until ys.lastIndex) for (i in 0 until xs.lastIndex) {
            val a = j * xs.size + i
            indices += listOf(a,a+1,a+xs.size,a+xs.size,a+1,a+xs.size+1)
        }
        val geo = MeshGeometry(Floats.wrap(coords.toFloatArray()), Floats.wrap(uvs.toFloatArray()), Ints.wrap(indices.toIntArray()))
        fun deltas(axis: String, v: Float): Floats {
            val result = mutableListOf<Float>()
            for (y in ys) for (x in xs) {
                var dx = 0.0
                var dy = 0.0
                when (axis) {
                    "Smile" -> {
                        val lip = exp(-((x-575)/30.0).pow(2)-((y-580)/15.0).pow(2))
                        dx = v*5*lip
                        dy = -v*10*lip
                    }
                    "GuardHand", "TapHand" -> {
                        val guard = axis == "GuardHand"
                        val cx = if (guard) 142.0 else 231.0
                        val cy = if (guard) 135.0 else 410.0
                        val localX = x-layer.left
                        val localY = y-layer.top
                        val w = exp(-((localX-cx)/106.0).pow(2)-((localY-cy)/140.0).pow(2))
                        if (guard) { dx=v*5*w; dy=-v*17*w }
                        else { dx=(localX-cx)*.25*w*v; dy=((localY-cy)*.25-22)*w*v }
                    }
                    "Tilt" -> {
                        val angle = v * .16
                        dx = (x-550)*(cos(angle)-1) - (y-642)*sin(angle)
                        dy = (x-550)*sin(angle) + (y-642)*(cos(angle)-1)
                    }
                    "Ponytail" -> {
                        val w = ((400-x)/220.0).coerceIn(0.0,1.0) * (y/887.0).pow(1.5)
                        dx = v * 105 * w
                        dy = v * 18 * w
                    }
                    "Blink", "Gaze" -> {
                        for ((cx,cy) in listOf(449 to 467, 628 to 451)) {
                            val ax = abs((x-cx)/60.0)
                            val ay = (y-cy)/36.0
                            val w = ((1.45-ax)/.5).coerceIn(0.0,1.0) * ((2.1-abs(ay))/.95).coerceIn(0.0,1.0)
                            if (axis=="Blink") dy += v * (cy+8-y)*w*.97
                            else dx += v*8*w*exp(-ax*ax*2)
                        }
                    }
                    "Sleeve" -> {
                        val w = exp(-((x-1360)/170.0).pow(2)-((y-618)/130.0).pow(2))
                        dx = -28*v*w
                        dy = -56*v*w
                    }
                    "Breath" -> {
                        val w = exp(-((y-280)/230.0).pow(2))
                        dx = (x-1337)*.025*w*v
                        dy = -7*w*v
                    }
                }
                result += (dx*layer.scale).toFloat()
                result += (dy*layer.scale).toFloat()
            }
            return Floats.wrap(result.toFloatArray())
        }
        val blends = layer.axes.map { axis ->
            BlendBinding(axis, Floats.values(-1f,0f,1f), 1, listOf(
                MeshShape(deltas(axis,-1f), 500f+order, 1f, Rgb.White, Rgb.Black), null,
                MeshShape(deltas(axis,1f), 500f+order, 1f, Rgb.White, Rgb.Black)))
        }
        val opacity = listOf("Guard", "Rest", "Reach").mapIndexed { index, pose ->
            val visible = if (layer.top == 0) pose == "Rest" else pose == layer.id
            KeyCell<ChannelValue>(Ints.values(index), ChannelValue.Scalar(if (visible) 1f else 0f))
        }
        val poses = KeyGrid(listOf(KeyAxis("Pose", Floats.values(-1f,0f,1f))), opacity)
        Mesh(layer.id, layer.id, parent=null, geometry=geo, offsets=KeyGrid.single(MeshOffsets(Floats.wrap(FloatArray(coords.size)))), page=0, drawOrder=500f+order, shapes=blends, channels=mapOf(Channel.OPACITY to poses))
    }
    val part = Part("PartSora","Sora", meshes.map { ChildRef.MeshRef(it.id) })
    val rig = RigIR(canvas=Canvas(520f,920f,260f,-460f), parameters=controls.map { Parameter(it,it,-1f,1f,0f,blend=true) } + Parameter("Pose","Gesture",-1f,1f,0f),
        parameterTree=(controls + "Pose").map { ParameterNode.Param(it) }, parts=listOf(part), rootChildren=listOf(ChildRef.PartRef(part.id)),
        meshes=meshes, renderRoot=RenderGroup(null,500,meshes.map { RenderMesh(it.id) }),
        textures=Textures(pages=listOf(TexturePage(2048,2048,Bytes.wrap(buffer.toByteArray()))),bindings=meshes.associate { it.id to 0 }))
    Compiler.export(Moc3Target,rig,ExportOptions("sora")) { relative,bytes ->
        val path=Path.of(args[1]).resolve(relative)
        Files.createDirectories(path.parent)
        Files.write(path,bytes)
    }
}
