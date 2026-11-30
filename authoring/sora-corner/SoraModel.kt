import io.github.psd2live.format.compile.*
import io.github.psd2live.format.model.*
import io.github.psd2live.targets.cubism.Moc3Target
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO
import kotlin.math.*

data class Layer(val id: String, val left: Int, val right: Int, val scale: Double, val dx: Double, val dy: Double, val axes: List<String>)

fun main(args: Array<String>) {
    val image = ImageIO.read(Path.of(args[0]).toFile())
    require(image.width == 1774 && image.height == 887)
    val atlas = BufferedImage(2048, 1024, BufferedImage.TYPE_INT_ARGB)
    atlas.createGraphics().also { it.drawImage(image, 0, 0, null); it.dispose() }
    val buffer = ByteArrayOutputStream()
    ImageIO.write(atlas, "png", buffer)
    val layers = listOf(
        Layer("Sleeves", 887, 1774, .69, -648.0, 279.0, listOf("Sleeve", "Breath")),
        Layer("Face", 0, 887, .45, 25.0, 20.0, listOf("Tilt", "Blink", "Ponytail", "Gaze"))
    )
    val controls = layers.flatMap { it.axes }
    val meshes = layers.mapIndexed { order, layer ->
        val coords = mutableListOf<Float>()
        val uvs = mutableListOf<Float>()
        val indices = mutableListOf<Int>()
        val xs = ((layer.left..layer.right step 22) + layer.right).distinct()
        val ys = ((0..887 step 18) + (408..512 step 5) + 887).distinct().sorted()
        for (y in ys) for (x in xs) {
            coords += (x * layer.scale + layer.dx).toFloat()
            coords += (y * layer.scale + layer.dy).toFloat()
            uvs += x / 2048f
            uvs += y / 1024f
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
        Mesh(layer.id, layer.id, parent=null, geometry=geo, offsets=KeyGrid.single(MeshOffsets(Floats.wrap(FloatArray(coords.size)))), page=0, drawOrder=500f+order, shapes=blends)
    }
    val part = Part("PartSora","Sora", meshes.map { ChildRef.MeshRef(it.id) })
    val rig = RigIR(canvas=Canvas(520f,920f,260f,-460f), parameters=controls.map { Parameter(it,it,-1f,1f,0f,blend=true) },
        parameterTree=controls.map { ParameterNode.Param(it) }, parts=listOf(part), rootChildren=listOf(ChildRef.PartRef(part.id)),
        meshes=meshes, renderRoot=RenderGroup(null,500,meshes.map { RenderMesh(it.id) }),
        textures=Textures(pages=listOf(TexturePage(2048,1024,Bytes.wrap(buffer.toByteArray()))),bindings=meshes.associate { it.id to 0 }))
    Compiler.export(Moc3Target,rig,ExportOptions("sora")) { relative,bytes ->
        val path=Path.of(args[1]).resolve(relative)
        Files.createDirectories(path.parent)
        Files.write(path,bytes)
    }
}
