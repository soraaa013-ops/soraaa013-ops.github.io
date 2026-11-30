import io.github.psd2live.format.compile.*
import io.github.psd2live.format.model.*
import io.github.psd2live.targets.cubism.Moc3Target
import java.awt.geom.Path2D
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.nio.file.*
import javax.imageio.ImageIO
import kotlin.math.*

data class V(val x:Double,val y:Double) {
    operator fun plus(p:V)=V(x+p.x,y+p.y)
    operator fun minus(p:V)=V(x-p.x,y-p.y)
    fun rotate(deg:Double):V {
        val a=Math.toRadians(deg)
        return V(x*cos(a)+y*sin(a), y*cos(a)-x*sin(a))
    }
}
fun mix(a:Double,b:Double,t:Double)=a+(b-a)*t
fun smooth(t:Double):Double {val n=t.coerceIn(0.0,1.0);return n*n*(3-2*n)}
data class Arm(val shoulder:V,val upper:Double,val fore:Double,val hand:Double,val foreshorten:Double,val depth:Double) {
    val elbow=shoulder+V(0.0,155.0*(1-.10*depth)).rotate(upper)
    val wrist=elbow+V(0.0,161.0*foreshorten).rotate(fore)
}
// Angles are measured from the hanging arm. The wrist follows both parent joints.
fun skeleton(g:Double,r:Double):Arm {
    val lift=smooth(g)
    val elbowLead=sin(Math.PI*g)
    val handLag=sin(Math.PI*g)*15
    return Arm(V(179.0+11*r,361.0-9*g-3*r),
        mix(-14-113*lift-13*elbowLead,-26.0,r),
        mix(55+98*g-12*elbowLead,121.0,r),
        mix(46+118*g-handLag,156.0,r),
        mix(1.0,.60,r),r)
}
data class Tile(val id:String,val art:BufferedImage,val tx:Int,val ty:Int,val w:Double,val h:Double,val pivotX:Double,val pivotY:Double)
fun main(args:Array<String>) {
    val source=Path.of(args[0]);val dir=source.parent
    val head=ImageIO.read(source.toFile()).getSubimage(0,0,887,887)
    val sheet=ImageIO.read(dir.resolve("limbs.png").toFile())
    fun crop(x:Int,y:Int,w:Int,h:Int)=sheet.getSubimage(x,y,w,h)
    // Cut the foreshortened hand at its painted cuff. Only the hand changes drawing.
    val point=BufferedImage(116,124,BufferedImage.TYPE_INT_ARGB)
    val outline=Path2D.Double()
    val contour=listOf(72 to 218,79 to 209,89 to 202,100 to 200,104 to 193,110 to 190,115 to 191,119 to 198,118 to 207,116 to 212,122 to 218,122 to 232,116 to 235,110 to 243,103 to 243,96 to 246,84 to 246,75 to 239,71 to 231)
    for ((i,q) in contour.withIndex()) {val x=q.first*2.0-136;val y=q.second*2.0-374;if(i==0)outline.moveTo(x,y) else outline.lineTo(x,y)}
    outline.closePath()
    point.createGraphics().also {it.clip=outline;it.drawImage(ImageIO.read(dir.resolve("reach.png").toFile()),-136,-374,null);it.dispose()}
    val tiles=listOf(
        Tile("Body",crop(120,0,395,602),900,0,382.0,585.0,0.0,0.0),
        Tile("Face",head,0,0,399.15,399.15,0.0,0.0),
        Tile("UpperArm",crop(798,69,283,472),1320,0,103.0,192.0,.52,.11),
        Tile("Forearm",crop(170,660,292,567),0,920,88.0,179.0,.52,.07),
        Tile("Hand",crop(779,703,266,478),320,920,57.0,111.0,.68,.08),
        Tile("Point",point,610,920,95.0,101.0,.10,.63))
    val atlas=BufferedImage(2048,2048,BufferedImage.TYPE_INT_ARGB)
    atlas.createGraphics().also {g->tiles.forEach {g.drawImage(it.art,it.tx,it.ty,null)};g.dispose()}
    val packed=ByteArrayOutputStream();ImageIO.write(atlas,"png",packed)
    fun position(tile:Tile,u:Double,v:Double,a:Arm):V {
        val p=V((u-tile.pivotX)*tile.w,(v-tile.pivotY)*tile.h)
        return when(tile.id){
            "Body"->V(90.0,298.0)+p
            "Face"->V(25.0,20.0)+p
            "UpperArm"->a.shoulder+V(p.x,p.y*(1-.10*a.depth)).rotate(a.upper)
            "Forearm"->a.elbow+V(p.x*(1+.10*a.depth),p.y*a.foreshorten).rotate(a.fore)
            "Point"->a.wrist+V(p.x,p.y).rotate(a.hand-156)
            else->a.wrist+V(p.x,p.y*(1-.33*a.depth)).rotate(a.hand)
        }
    }
    val secondary=listOf("Blink","Gaze","Smile","Brows","Breath","HairFollow","Chin","Cuff","AimX","AimY")
    fun offset(tile:Tile,p:V,axis:String,v:Double):V {
        val x=p.x;val y=p.y
        val head=tile.id=="Face"
        fun weight(cx:Double,cy:Double,rx:Double,ry:Double)=exp(-((x-cx)/rx).pow(2)-((y-cy)/ry).pow(2))
        return when(axis){
            "AimX","AimY"->{
                val along=if(tile.id=="Forearm")smooth((v-.07)/.9) else 1.0
                if(axis=="AimX") V(39*along,0.0) else V(0.0,46*along)
            }
            "Breath"->V(0.0,-3.2*(1-smooth((y-350)/430)))
            "Chin"->if(head)V(0.0,6.5*smooth(y/310)) else V(0.0,2.4*(1-smooth((y-350)/300)))
            "HairFollow"->V(0.0,if(head)12.0*weight(92.0,327.0,67.0,99.0) else 0.0)
            "Cuff"->if(tile.id=="Forearm")V(-2.5,2.0) else V(0.0,0.0)
            "Brows"->V(0.0,5.5*weight(236.0,201.0,15.0,9.0)+5.0*weight(295.0,195.0,14.0,9.0)-2.0*weight(318.0,191.0,14.0,9.0))
            "Smile"->V(2.4,-4.5).let {val w=weight(283.0,281.0,17.0,9.0);V(it.x*w,it.y*w)}
            else->{
                var dx=0.0;var dy=0.0
                for ((cx,cy) in listOf(227 to 230,308 to 223)){
                    val ex=abs(x-cx)/27;val ey=abs(y-cy)/16
                    val w=((1.46-ex)/.5).coerceIn(0.0,1.0)*((2.0-ey)/.95).coerceIn(0.0,1.0)
                    if(axis=="Blink")dy+=(cy+3-y)*w*.97 else dx+=6.0*w*exp(-ex*ex*2)
                }
                V(dx,dy)
            }
        }
    }
    val keys=(0..8).map{it/8f}
    val axes=listOf("Lift","Extend").map{KeyAxis(it,Floats.wrap(keys.toFloatArray()))}
    val neutral=skeleton(0.0,0.0)
    val meshes=tiles.mapIndexed { order,t ->
        val arm=order>=2
        val xs=(0..(if(arm)8 else 34)).map{it.toDouble()/(if(arm)8 else 34)}
        val ys=((0..(if(arm)14 else 46)).map{it.toDouble()/(if(arm)14 else 46)}+
                (if(t.id=="Face")(405..515 step 6).map{it/887.0} else emptyList())).distinct().sorted()
        val uv=ys.flatMap{v->xs.map{u->V(u,v)}}
        val rest=uv.map{position(t,it.x,it.y,neutral)}
        fun floats(points:List<V>)=Floats.wrap(points.flatMap{listOf(it.x.toFloat(),it.y.toFloat())}.toFloatArray())
        val tri=mutableListOf<Int>()
        for(j in 0 until ys.lastIndex)for(i in 0 until xs.lastIndex){val k=j*xs.size+i;tri+=listOf(k,k+1,k+xs.size,k+xs.size,k+1,k+xs.size+1)}
        val geometry=MeshGeometry(floats(rest),floats(uv.map{V((t.tx+it.x*t.art.width)/2048,(t.ty+it.y*t.art.height)/2048)}),Ints.wrap(tri.toIntArray()))
        val grid=if(!arm) KeyGrid.single(MeshOffsets(Floats.wrap(FloatArray(rest.size*2)))) else KeyGrid(axes,
            keys.flatMapIndexed{i,g->keys.mapIndexed{j,r->
                val pose=skeleton(g.toDouble(),r.toDouble())
                KeyCell(Ints.values(i,j),MeshOffsets(floats(uv.mapIndexed{k,q->position(t,q.x,q.y,pose)-rest[k]})))
            }})
        val z=500f+order
        val local=when(t.id){
            "Face"->listOf("Blink","Gaze","Smile","Brows","Chin","Breath","HairFollow")
            "Forearm"->listOf("Cuff","Breath","Chin","AimX","AimY")
            "Hand","Point"->listOf("Breath","Chin","AimX","AimY")
            else->listOf("Breath","Chin")
        }
        val restAlpha=if(t.id=="Point") 0f else 1f
        val shapes=local.map{id->
            val delta=rest.mapIndexed{k,p->offset(t,p,id,uv[k].y)}
            BlendBinding(id,Floats.values(-1f,0f,1f),1,listOf(
                MeshShape(floats(delta.map{V(-it.x,-it.y)}),z,restAlpha,Rgb.White,Rgb.Black),null,
                MeshShape(floats(delta),z,restAlpha,Rgb.White,Rgb.Black)))
        }
        val channels=if(t.id in listOf("Point","Hand")){
            val values=if(t.id=="Point")listOf(0f,0f,1f,1f) else listOf(1f,1f,0f,0f)
            mapOf(Channel.OPACITY to KeyGrid(listOf(KeyAxis("Extend",Floats.values(0f,.59f,.86f,1f))),
                values.mapIndexed{i,v-> KeyCell<ChannelValue>(Ints.values(i),ChannelValue.Scalar(v))}))
        }else emptyMap()
        Mesh(t.id,t.id,parent=null,geometry=geometry,offsets=grid,page=0,drawOrder=z,shapes=shapes,channels=channels)
    }
    val part=Part("PartSora","Sora",meshes.map{ChildRef.MeshRef(it.id)})
    val params=listOf("Lift","Extend").map{Parameter(it,it,0f,1f,0f)}+secondary.map{Parameter(it,it,-1f,1f,0f,blend=true)}
    val rig=RigIR(canvas=Canvas(520f,920f,260f,-460f),parameters=params,parameterTree=params.map{ParameterNode.Param(it.id)},
        parts=listOf(part),rootChildren=listOf(ChildRef.PartRef(part.id)),meshes=meshes,renderRoot=RenderGroup(null,500,meshes.map{RenderMesh(it.id)}),
        textures=Textures(pages=listOf(TexturePage(2048,2048,Bytes.wrap(packed.toByteArray()))),bindings=meshes.associate{it.id to 0}))
    Compiler.export(Moc3Target,rig,ExportOptions("sora")){relative,bytes->
        val path=Path.of(args[1]).resolve(relative);Files.createDirectories(path.parent);Files.write(path,bytes)
    }
}
