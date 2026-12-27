"""Build the Kestrel 07 glTF. Run with blender -b -t 4 --factory-startup -P tools/build_pod.py.

All hardpoints below are in game metres (+Z forward, Y up). No external assets.
Use -- --source path/to/file.blend to keep an editable Blender file.
"""
import sys
from pathlib import Path
from math import sin, cos, pi, tau, radians
from collections import defaultdict
from random import Random

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree


bpy.ops.wm.read_factory_settings(use_empty=True)
vertices = defaultdict(list)
faces = defaultdict(list)
smooth = defaultdict(list)


def paint(name, hex_color, metal, rough, strength=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    srgb = bytes.fromhex(hex_color)
    color = [((c/255 + .055)/1.055)**2.4 for c in srgb] + [1.]
    shader = mat.node_tree.nodes.get("Principled BSDF").inputs
    shader["Base Color"].default_value = color
    shader["Metallic"].default_value = metal
    shader["Roughness"].default_value = rough
    if strength:
        shader["Emission Color"].default_value = color
        shader["Emission Strength"].default_value = strength
    mat.diffuse_color = color
    return name


white = paint("Porcelain", "ecdcbc", .32, .38)
red = paint("Vermilion", "e8411c", .34, .37)
dark = paint("Carbon", "393a40", .36, .54)
metal = paint("Titanium", "acadaf", .71, .38)
gold = paint("Brass", "d99851", .63, .34)
glass = paint("Glass", "12405d", .61, .12)
ion = paint("Ion", "56e8ff", .05, .21, 3.6)
amber = paint("Beacon", "ff5813", .13, .22, 3.)


def loft(mat, loops, curved=False, closed=False):
    """Join equal-length sections. 'closed' returns to start along the profile."""
    n = len(loops[0])
    i = len(vertices[mat])
    for loop in loops:
        assert len(loop) == n
        vertices[mat].extend((x, -z, y) for x, y, z in loop)
    for k in range(len(loops) if closed else len(loops)-1):
        a, b = i + k*n, i + ((k+1) % len(loops))*n
        for j in range(n):
            h = (j+1) % n
            faces[mat].append((a+j, a+h, b+h, b+j))
            smooth[mat].append(curved)
    if not closed:
        faces[mat].extend((tuple(reversed(range(i, i+n))), tuple(range(b, b+n))))
        smooth[mat].extend([False, False])


def ring(mat, x, y, profile, n=32, closed=False, curved=True):
    loft(mat, [[(x+r*cos(tau*j/n), y+r*sin(tau*j/n), z) for j in range(n)]
               for z, r in profile], curved, closed)


def panel(mat, x, y, angle, arc, profile, n=5):
    """Swept nacelle plate. Each row is (Z, radius, wall thickness, angular drift)."""
    loops = []
    for z, radius, depth, turn in profile:
        section = []
        for k in range(n+1):
            a = radians(angle + turn + arc*(k/n-.5))
            section.append((x+radius*cos(a), y+radius*sin(a), z))
        for k in reversed(range(n+1)):
            a = radians(angle + turn + arc*(k/n-.5))
            section.append((x+(radius-depth)*cos(a), y+(radius-depth)*sin(a), z))
        loops.append(section)
    loft(mat, loops)


def rail(mat, profile, bevel=.25):
    """Chined fuselage parts. Rows are (Z, center X, center Y, half-width, half-height)."""
    b = 1-bevel
    section = [(1,b), (b,1), (-b,1), (-1,b), (-1,-b), (-b,-1), (b,-1), (1,-b)]
    loft(mat, [[(x+w*u, y+h*v, z) for u, v in section] for z,x,y,w,h in profile])


def pipe(mat, profile, sides=8):
    loops = []
    for j, (x,y,z,r) in enumerate(profile):
        a, b = profile[max(0,j-1)], profile[min(len(profile)-1,j+1)]
        d = (Vector(b[:3])-Vector(a[:3])).normalized()
        right = d.cross(Vector((0,1,0))).normalized()
        up = d.cross(right)
        loops.append([Vector((x,y,z)) + right*r*cos(k*tau/sides) + up*r*sin(k*tau/sides)
                      for k in range(sides)])
    loft(mat, loops, True)


def burner(x, y, z, scale):
    def part(mat, profile):
        ring(mat, x, y, [(z+u*scale, r*scale) for u,r in profile], 28, True)
    # Variable-area petals and nested luminous turbine rings.
    part(metal, [(0,.75), (.05,.82), (.63,.71), (.52,.56), (.10,.61)])
    part(dark, [(.045,.73), (.11,.7), (.44,.58), (.35,.45), (.08,.56)])
    part(ion, [(.025,.69), (.05,.72), (.10,.67), (.07,.57), (.04,.58)])
    part(gold, [(.12,.51), (.18,.55), (.28,.5), (.18,.4)])
    part(ion, [(.12,.45), (.15,.49), (.31,.44), (.28,.20), (.16,.22)])
    ring(metal, x, y, [(z+.07*scale,.08*scale),(z+.26*scale,.26*scale)], 16)
    ring(ion, x, y, [(z+.05*scale,.07*scale),(z+.09*scale,.11*scale)], 12)
    for k in range(14):
        panel(dark if k%2 else metal, x, y, k*360/14, 21,
              [(z-.025*scale,.79*scale,.058*scale,0),
               (z+.29*scale,.92*scale,.19*scale,0),
               (z+.57*scale,.88*scale,.19*scale,0)], 2)
        if scale == 1:
            # Exposed thrust vectoring vanes and standoff fasteners.
            panel(metal if k%2 else dark,x,y,k*360/14+12.86,3.8,
                  [(z-.21,.845,.073,0),(z+.02,.964,.219,0),
                   (z+.32,.998,.181,0),(z+.63,.955,.12,0)],1)
            a = radians(k*360/14)
            ring(gold if k%2 else dark,x+.765*cos(a),y+.765*sin(a),
                 [(z-.062,.033),(z-.025,.046)],6)
        if k%2:
            panel(dark,x,y,k*360/14,8,
                  [(z+.038*scale,.728*scale,.141*scale,0),
                   (z+.18*scale,.712*scale,.141*scale,8)],1)
        else:
            panel(gold,x,y,k*360/14,11,
                  [(z-.032*scale,.804*scale,.054*scale,0),
                   (z+.111*scale,.873*scale,.073*scale,0)],1)


def thruster(s):
    x, y = s*2.56, .22
    burner(x,y,.70,1)
    ring(dark,x,y,[(1.04,.74),(1.23,.92),(1.65,.92),(1.92,.76),
                   (3.7,.85),(4.06,.96),(5.72,1.01),(6.01,.93)])
    # Afterburner bands, radiator stack and exposed heat shielding.
    for z, r, w, mat in [(1.21,.94,.085,gold),(1.36,.95,.09,ion),(1.50,.97,.20,metal),
                         (1.78,.888,.08,gold),(1.98,.87,.06,metal),(2.12,.87,.055,metal),
                         (2.26,.87,.055,metal),(2.40,.87,.055,metal),(2.54,.87,.055,metal),
                         (2.65,.92,.18,gold),(3.10,.97,.21,red),(3.34,.976,.055,white),
                         (3.46,.96,.1,dark),(3.69,.98,.19,metal),(3.9,1.03,.08,ion)]:
        ring(mat,x,y,[(z,r*.95),(z+w*.18,r),(z+w*.82,r),(z+w,r*.95)],24)
    for k in range(8):
        a = 22.5+k*45
        panel(white if k in (1,2,5,6) else red,x,y,a,40,
              [(1.43,.984,.08,-5*s),(1.53,1.035,.1,-5*s),(1.90,1.048,.23,-3*s),
               (2.02,.971,.14,0)],4)
        panel(dark,x,y,a,19,[(1.56,1.053,.10,-5*s),(1.76,1.06,.1,-4*s)],2)
        panel(amber,x,y,a,14,[(1.6,1.062,.05,-5*s),(1.66,1.065,.05,-5*s)],2)
        panel(metal,x,y,a+21,6,[(1.79,.99,.14,0),(2.69,.969,.15,0)],1)
        panel(dark,x,y,a,33,[(2.7,.95,.1,0),(2.86,1.01,.15,0),(3.14,.969,.16,0)],3)
        panel(metal,x,y,a+13,3,[(1.5,1.049,.05,-5*s),(1.75,1.054,.074,-4*s)],1)
        panel(dark,x,y,a+13,3,[(1.85,1.057,.05,-3*s),(1.99,1,.045,0)],1)
    # Split ivory intake cowl, polished lip, recessed stator vanes.
    for k in range(6):
        a = 30+k*60
        panel(white if k not in (1,4) else red,x,y,a,57,
              [(3.94,1.04,.134,9*s),(4.2,1.117,.17,6*s),(5.57,1.165,.2,0),
               (5.93,1.135,.16,0)],7)
        panel(red if k not in (1,4) else white,x,y,a,56,
              [(5.41,1.177,.053,1*s),(5.62,1.18,.055,0)],7)
        if k not in (1,4):
            panel(dark,x,y,a,32,[(4.252,1.135,.1,5*s),(4.496,1.148,.083,5*s)],4)
            panel(metal,x,y,a,29,[(4.338,1.146,.025,5*s),(4.411,1.154,.031,5*s)],4)
            panel(amber,x,y,a,18,[(4.557,1.147,.055,5*s),(4.607,1.151,.055,5*s)],3)
            panel(red,x,y,a,56,[(5.21,1.165,.035,2*s),(5.263,1.169,.035,2*s)],7)
    ring(red,x,y,[(5.95,1.13),(6.18,1.169),(6.32,1.13),(6.34,.98),
                  (6.29,.91),(5.95,.88)],32,True)
    # Recessed trim rails and irregular chips in the intake leading edges.
    dirt = Random(873+s)
    for k in range(6):
        a = (k+1)*60
        panel(dark,x,y,a,3.5,[(4.11,1.13,.161,6*s),(5.53,1.17,.072,0),
                              (5.914,1.141,.07,0)],1)
        panel(metal,x,y,a,2.1,[(4.48,1.15,.062,4*s),(5.26,1.179,.055,s)],1)
    for _ in range(52):
        a = dirt.random()*360
        start = dirt.uniform(5.99,6.16)
        end = min(6.18,start+dirt.uniform(.024,.192))
        panel(metal if dirt.random()<.58 else dark,x,y,a,dirt.uniform(.6,3.5),
              [(start,1.139+(start-5.95)*.17,.024,0),
               (end,1.14+(end-5.95)*.17,.022,dirt.uniform(-1.5,1.5))],1)
    ring(metal,x,y,[(6.24,.929),(6.32,.985),(6.37,.948),(6.30,.84),(6.19,.842)],32,True)
    ring(ion,x,y,[(6.14,.88),(6.22,.86),(6.22,.82),(6.14,.82)],32,True)
    ring(dark,x,y,[(5.83,.91),(6.04,.87)])
    for j in range(16):
        a = j*22.5
        panel(metal,x,y,a,10,[(6.05,.812,.55,0),(6.17,.83,.57,9*s)],1)
    ring(metal,x,y,[(6.01,.35),(6.17,.33),(6.40,.20),(6.49,.063)],20)
    ring(red,x,y,[(6.15,.34),(6.25,.309)],20)
    # Dorsal spine, paired fuel feed tubes and cooling slots.
    rail(white,[(2.33,x,y+.94,.18,.055),(2.96,x,y+1.02,.32,.14),
                (3.76,x,y+1.06,.31,.17),(4.72,x,y+1.09,.235,.113),
                (5.15,x,y+1.12,.16,.045)])
    for i in range(5):
        z = 2.93 + i*.16
        rail(dark,[(z,x,y+1.148+i*.014,.22,.038),(z+.09,x,y+1.18+i*.014,.22,.024)])
    for d in (-1,1):
        pipe(gold,[(x+d*.49,y+.82,1.76,.055),(x+d*.48,y+.9,2.18,.055),
                   (x+d*.48,y+.94,3.28,.055),(x+d*.50,y+.89,4.34,.055)])
    # Outer split stabilizer ears, energized inboard couplers.
    rail(dark,[(1.54,x+s*.96,y+1.07,.042,.12),(2.04,x+s*.9,y+.88,.083,.32),
              (3.15,x+s*.80,y+.60,.095,.27),(4.79,x+s*.88,y+.47,.051,.105)])
    rail(red,[(.97,x+s*1.107,y+1.14,.05,.083),(1.55,x+s*.97,y+1.151,.116,.105),
              (2.16,x+s*.89,y+1.09,.115,.143),(3.72,x+s*.864,y+.70,.092,.06)])
    pipe(metal,[(x+s*.701,y+.62,1.5,.061),(x+s*1.105,y+1.136,.99,.052)])
    pipe(gold,[(x+s*.775,y+.693,1.405,.083),(x+s*.921,y+.889,1.232,.074)])
    for k in range(3):
        z=1.52+k*.24
        rail(metal,[(z,x+s*(.974-.033*k),y+1.226-k*.025,.11,.039),
                    (z+.056,x+s*(.967-.033*k),y+1.223-k*.025,.11,.041)])
    rail(dark,[(3.19,x-s*.91,.33,.18,.14),(3.35,x-s*1.03,.33,.18,.24),
               (3.77,x-s*1.03,.33,.18,.24),(3.91,x-s*.91,.33,.18,.14)])
    pipe(gold,[(x-s*1.03,.33,3.56,.237),(x-s*1.185,.33,3.56,.204)],12)
    pipe(ion,[(x-s*1.19,.33,3.56,.164),(x-s*1.23,.33,3.56,.15)],12)
    # The tow yoke attaches inside each engine so the cables clear the thrust cones.
    rail(metal,[(1.31,x-s*.93,.20,.09,.11),(1.84,x-s*.90,.15,.18,.21),
                (2.72,x-s*.85,.12,.13,.12)])
    for h in (-1,1):
        pipe(dark,[(s*.736,-.06+h*.12,-1.61,.075),(s*1.015,-.176+h*.17,-.91,.062),
                   (s*1.24,-.16+h*.18,-.04,.067),(s*1.67,.16+h*.13,1.52,.084)])
    pipe(gold,[(s*.713,-.049,-1.61,.08),(s*1.03,-.19,-.87,.07),
               (s*1.24,-.16,-.04,.066),(s*1.67,.16,1.52,.079)])
    pipe(metal,[(s*.801,-.074,-1.442,.135),(s*1.075,-.188,-.718,.122)])
    pipe(gold,[(s*1.52,.045,.97,.101),(s*1.65,.146,1.45,.121)])


def pilot_pod():
    burner(0,-.04,-3.585,.435)
    # Preserve the central nozzle while tapering and shortening the operator shell.
    shell_start = {name:len(pts) for name,pts in vertices.items()}
    rail(dark,[(-3.41,0,-.047,.42,.36),(-3.06,0,.02,.81,.55),
               (-2.43,0,.0,1.13,.62),(-1.5,0,-.06,1.12,.58),
               (.56,0,-.02,.62,.33),(1.54,0,.03,.151,.16)],.47)
    rail(white,[(-3.26,0,.37,.38,.123),(-2.79,0,.47,.84,.24),
                (-2.18,0,.46,1.05,.292),(-.8,0,.20,.917,.245),
                (.79,0,.141,.61,.26),(1.86,0,.13,.08,.116)],.43)
    rail(red,[(-3.33,0,-.39,.33,.101),(-2.63,0,-.48,.98,.19),
              (-1.56,0,-.52,1.055,.161),(.7,0,-.29,.51,.095),(1.66,0,-.012,.12,.09)])
    # Smoked canopy and the structural hoop behind the pilot.
    canopy = [(-2.38,.32,.48,.29),(-2.01,.48,.59,.54),(-1.6,.45,.641,.68),
              (-1.05,.404,.645,.648),(-.47,.34,.573,.561),(.15,.31,.438,.384),
              (.74,.28,.259,.17),(1.01,.23,.065,.05)]
    loft(glass,[[(w*cos(k*tau/24),y+h*sin(k*tau/24),z) for k in range(24)]
                for z,y,w,h in canopy],True)
    rail(red,[(-2.67,0,.52,.57,.155),(-2.25,0,.624,.704,.348),
              (-1.94,0,.668,.694,.431),(-1.848,0,.61,.65,.41)],.57)
    rail(dark,[(-3.306,0,.38,.351,.123),(-2.73,0,.612,.423,.204),
               (-2.25,0,.79,.334,.22),(-2.05,0,.91,.211,.153)])
    for i in range(4):
        z = -3.19 + i*.17
        rail(metal,[(z,0,.55+i*.088,.316,.048),(z+.08,0,.638+i*.088,.303,.027)])
    for s in (-1,1):
        # Swept rear booms, cutouts and canted twin tail.
        rail(dark,[(-3.44,s*1.45,.06,.231,.203),(-3.09,s*1.39,.075,.393,.313),
                   (-2.54,s*1.17,.096,.52,.349),(-1.57,s*.94,.09,.357,.334),
                   (-.689,s*.908,.061,.145,.193)])
        rail(red,[(-3.475,s*1.473,.15,.168,.091),(-3.255,s*1.427,.224,.349,.167),
                  (-2.57,s*1.215,.313,.444,.208),(-1.07,s*.918,.196,.222,.212),
                  (-.52,s*.831,.102,.086,.093)])
        rail(white,[(-3.26,s*.86,.09,.219,.182),(-2.95,s*.87,.216,.308,.31),
                    (-2.36,s*.863,.33,.34,.315),(-1.30,s*.751,.217,.212,.266),
                    (.84,s*.447,.207,.161,.15),(1.53,s*.184,.205,.063,.04)])
        rail(amber,[(-3.471,s*1.442,.006,.209,.049),(-3.41,s*1.434,.006,.204,.048)])
        rail(ion,[(-3.332,s*.832,-.005,.173,.041),(-3.228,s*.823,-.005,.191,.06)])
        rail(metal,[(-3.224,s*.57,-.01,.068,.221),(-2.84,s*.558,-.077,.137,.295)])
        rail(dark,[(-3.515,s*2.05,1.20,.047,.139),(-3.322,s*1.736,.781,.083,.587),
                    (-2.75,s*1.532,.663,.095,.495),(-1.85,s*1.239,.26,.061,.086)])
        for j in range(3):
            x = 1.723+j*.097
            z = -3.319-j*.058
            rail(metal,[(z-.036,s*(x+.076),.702+j*.143,.041,.129),
                        (z+.094,s*(x-.096),.765+j*.143,.042,.114)])
        rail(red,[(-3.545,s*2.071,1.325,.053,.064),(-3.299,s*1.75,1.292,.091,.121),
                  (-2.843,s*1.572,1.143,.099,.079),(-2.59,s*1.49,.999,.066,.04)])
        rail(dark,[(-3.51,s*1.744,.496,.065,.043),(-3.20,s*1.663,.49,.092,.088),
                   (-2.69,s*1.486,.458,.124,.112)])
        rail(ion,[(-3.532,s*2.044,1.151,.036,.112),(-3.422,s*1.898,.92,.061,.099)])
        # Twin heat sinks, amber kill lights, visible rear suspension.
        rail(dark,[(-3.23,s*.862,.236,.134,.111),(-2.96,s*.874,.442,.207,.134),
                   (-2.57,s*.873,.575,.18,.117),(-2.18,s*.84,.55,.141,.105)])
        for j in range(4):
            z = -3.034+j*.115
            y = .543+j*.039
            rail(metal,[(z,s*.865,y,.159,.031),(z+.04,s*.866,y+.085,.158,.019)])
        rail(amber,[(-3.249,s*.863,.261,.125,.031),(-3.139,s*.86,.312,.129,.057)])
        rail(dark,[(-3.29,s*1.36,.331,.131,.044),(-2.62,s*1.237,.501,.144,.051),
                   (-2.02,s*1.033,.441,.088,.059)])
        pipe(gold,[(s*1.389,.391,-3.219,.049),(s*1.257,.563,-2.64,.046),
                   (s*1.088,.501,-2.074,.039)])
        pipe(metal,[(s*1.393,.393,-3.224,.077),(s*1.344,.46,-2.999,.077)])
        pipe(dark,[(s*.541,-.212,-3.222,.101),(s*1.038,-.135,-3.273,.133)])
        pipe(gold,[(s*.659,-.19,-3.242,.119),(s*.746,-.171,-3.264,.126)])
        pipe(gold,[(s*1.112,-.038,-1.81,.11),(s*1.075,-.117,-.988,.132),
                   (s*1.116,-.11,-.65,.128)])
        pipe(metal,[(s*1.016,-.055,-1.06,.157),(s*1.089,-.094,-.85,.192)])
        pipe(ion,[(s*1.085,-.09,-.831,.158),(s*1.108,-.09,-.76,.153)])
        # Canopy sills.
        pipe(dark,[(s*.642,.58,-2.07,.067),(s*.664,.42,-1.12,.065),
                   (s*.554,.37,-.221,.059),(s*.234,.36,.789,.054)])
    # Custom 07 racing stencil on the dorsal tail plate and both engine spines.
    for x,y,z,scale in [(0,.999,-2.36,1.10),(-2.56,1.452,4.185,1),(2.56,1.452,4.185,1)]:
        slope = -.044 if x else .442
        if not x:
            rail(dark,[(z+d*.261,0,y-.056+slope*d*.261,.291,.047) for d in (-1,1)])
        for u,v,w,t in [(.193,0,.032,.166),(.061,0,.032,.166),(.127,.17,.097,.032),
                        (.127,-.17,.097,.032),(-.125,.17,.099,.032),(-.128,-.022,.034,.175)]:
            # Looking down +Z, screen right is -X.
            rail(white if x == 0 else dark,[
                (z+(v+d*t)*scale,x+(u+(-.058*d if u==-.128 else 0))*scale,
                 y+(v+d*t)*slope*scale,w*scale,.009) for d in (-1,1)])
    for name,points in vertices.items():
        for i in range(shell_start.get(name,0),len(points)):
            x,back,y = points[i]
            if back < -3:
                continue  # Engine numbers
            taper = min(1,max(0,(abs(x)-.28)/.66))
            points[i]=(x*(1-.285*taper),back+max(0,2.1-back)*.20,
                       y*(1-.31*taper))


for side in (-1,1):
    thruster(side)
pilot_pod()


def bake_finish():
    """Bake crevice shading and heat patina once; no real-time AO pass or texture fetches."""
    points, polygons = [], []
    for name, pts in vertices.items():
        offset = len(points)
        polygons.extend(tuple(offset+i for i in f) for f in faces[name])
        points.extend(pts)
    tree = BVHTree.FromPolygons(points, polygons)
    samples = []
    for j in range(22):
        z = (j+.5)/22
        r = (1-z*z)**.5
        samples.append(Vector((cos(j*2.39996)*r,sin(j*2.39996)*r,z)))
    grain = Random(90611)
    for name in (white,red,dark,metal,gold):
        geo = bpy.data.meshes[name]
        colors = geo.color_attributes.new('Patina','BYTE_COLOR','POINT')
        for v in geo.vertices:
            x,back,y = v.co
            n = v.normal
            origin = v.co+n*.018
            align = n.to_track_quat('Z','Y')
            shade = 0.
            for direction in samples:
                hit = tree.ray_cast(origin,align@direction,.41)[3]
                if hit is not None:
                    shade += 1-hit/.41
            # Avoid blackening small features imprisoned under another layer of armour.
            light = .33+.67*(1-shade/len(samples))**2
            heat = max(0.,1-abs(back+.75)/1.6) if abs(x)>1.6 else max(0.,back-2.97)
            value = light*grain.uniform(.74,1.)*(1-.25*heat)
            colors.data[v.index].color=(value,value*(1-.07*heat),value*(1-.19*heat),1.)
        geo.color_attributes.active_color=colors


# One mesh per finish. Recalculate winding after mirroring the aerodynamic profiles.
for name, points in vertices.items():
    geo = bpy.data.meshes.new(name)
    geo.from_pydata(points,[],faces[name])
    geo.materials.append(bpy.data.materials[name])
    geo.polygons.foreach_set("use_smooth", smooth[name])
    bm = bmesh.new()
    bm.from_mesh(geo)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(geo)
    bm.free()
    geo.update()
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(name,geo))

bake_finish()
out = Path(__file__).resolve().parents[1] / "public" / "vehicles" / "kestrel.glb"
out.parent.mkdir(exist_ok=True,parents=True)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_yup=True,
                          export_animations=False, export_texcoords=False,
                          export_vertex_color='ACTIVE')
print(out, out.stat().st_size, 'bytes')
if "--source" in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index('--source')+1]).resolve()))

