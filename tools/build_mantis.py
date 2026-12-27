"""Build the Mantis 09 glTF. Run with blender -b -t 4 --factory-startup -P tools/build_mantis.py.

All hardpoints below are in game metres (+Z forward, Y up). No external assets.
Use -- --source path/to/file.blend to keep an editable Blender file.
"""
import sys
from pathlib import Path
from math import copysign, sin, cos, pi, tau, radians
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


jade = paint("Jade", "098079", .50, .30)
white = paint("Celadon", "92ead0", .30, .29)
dark = paint("Carbon", "36363c", .55, .42)
metal = paint("Iridium", "989089", .79, .33)
gold = paint("Copper", "fba548", .67, .28)
glass = paint("Obsidian", "331f26", .59, .12)
ion = paint("Ion", "3cfdde", .10, .20, 2.6)
amber = paint("Beacon", "ff7a25", .13, .22, 2.7)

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




def power(v,n):
    return copysign(abs(v)**n,v)


def shell(mat, rows, n=24, p=.60, lean=0., closed=False):
    """Loft a superelliptic shell, optionally banking its sides outward."""
    section = [(power(cos(tau*i/n),p), power(sin(tau*i/n),p)) for i in range(n)]
    loft(mat, [[(x+a*w+lean*b*h,y+b*h,z) for a,b in section]
               for z,x,y,w,h in rows], True, closed)


def exhaust(x,y,z,s):
    # High bypass annulus. The central ceramic tile and thin lit rim remain
    # visible through interpolated flame opacity at idle.
    def annulus(mat, profile):
        ring(mat,x,y,[(z+u*s,r*s) for u,r in profile],40,True)
    annulus(dark,[(0,.72),(.025,.78),(.15,.835),(.67,.775),(.64,.49),(.46,.46)])
    annulus(gold,[(.00,.722),(.008,.775),(.052,.794),(.088,.729),(.024,.688)])
    annulus(ion,[(.009,.691),(.038,.711),(.173,.634),(.149,.52),(.081,.537)])
    annulus(metal,[(.138,.527),(.175,.567),(.302,.55),(.331,.425),(.197,.402)])
    ring(ion,x,y,[(z+.187*s,.406*s),(z+.251*s,.498*s),(z+.487*s,.442*s)],32)
    ring(gold,x,y,[(z+.086*s,.042*s),(z+.11*s,.124*s),(z+.241*s,.246*s)],24)
    ring(amber,x,y,[(z+.081*s,.047*s),(z+.09*s,.093*s)],16)
    for j in range(16):
        a = j*22.5
        panel(metal if j%2 else dark,x,y,a,18.8,
              [(z+.036*s,.805*s,.064*s,0),(z+.259*s,.929*s,.13*s,3),
               (z+.465*s,.956*s,.174*s,6),(z+.773*s,.875*s,.145*s,9)],2)
        if s < .9:
            continue
        panel(amber if j%2 else gold,x,y,a+1,8,
              [(z+.081,.84,.042,0),(z+.238,.941,.052,3)],1)
        panel(dark,x,y,a+11.25,3.5,
              [(z-.09,.86,.116,0),(z+.174,.959,.205,2),
               (z+.72,.922,.177,6)],1)
        b = radians(a+11.25)
        ring(metal,x+.809*cos(b),y+.809*sin(b),
             [(z-.105,.031),(z-.069,.041)],6)
        panel(metal,x,y,a+1,12.5,[(z+.272,.943,.028,2),
                                  (z+.297,.955,.041,2)],2)


def armor_plate(s,mat,start,end,x,y,w,h,sweep,tilt,edge=.05):
    """An open-bottom curved turbine scale with a swept, flared trailing edge."""
    def scale(z,width,height,shift):
        return [(s*(x+width*a),y+height*b+tilt*a,z+shift*abs(a)**1.8)
                for a,b in outline]
    top = [(power(cos(pi*i/16),.69),power(sin(pi*i/16),.84)) for i in range(17)]
    outline = top + [(a*.924,b*.871-.032) for a,b in reversed(top)]
    loft(mat,[scale(start,w*.96,h*.948,sweep),
              scale(start+edge,w,h,sweep),
              scale(start+edge+.047,w,h*1.003,sweep),
              scale(end,w*.914,h*.692,sweep*.5)],True)


def claw(s):
    x = s*2.56
    exhaust(x,.22,.7,1)
    # Narrow segmented core widening to the chin intake.
    ring(dark,x,.22,[(1.03,.79),(1.33,.923),(1.46,.942),(1.6,.804),(2.3,.75),
                     (3.15,.71),(4.56,.739),(5.54,.826)],36)
    for z,r,m in [(1.33,.946,gold),(1.47,.958,metal),(1.56,.899,ion),
                  (1.7,.862,metal),(1.89,.841,metal),(2.08,.814,metal),
                  (2.26,.808,metal),(2.44,.826,gold),(2.58,.817,metal)]:
        ring(m,x,.22,[(z,r-.062),(z+.016,r),(z+.061,r),(z+.078,r-.064)],28)
    for j in range(12):
        a = j*30
        panel(dark,x,.22,a,16,[(1.264,.958,.196,0),(1.38,.985,.141,0),
                                (1.567,.94,.131,0),(1.717,.89,.141,0)],2)
        panel(gold,x,.22,a,8,[(1.39,.989,.075,0),(1.495,.978,.065,0)],1)
        a = radians(a+15)
        pipe(metal if j%3 else gold,[(x+.881*cos(a),.22+.881*sin(a),1.408,.045),
                                    (x+.874*cos(a),.22+.874*sin(a),1.936,.047),
                                    (x+.839*cos(a),.22+.839*sin(a),2.593,.046)],6)
    # Overlapping dorsal chitin. Copper lips follow the same progressive sweep.
    for j in range(4):
        z = 1.835+j*.653
        w = .945+j*.049
        h = 1.072+j*.01
        x0 = 2.54-.018*j
        armor_plate(s,dark,z-.035,z+.944,x0,.242,w*.991,h*.955,.347,.066)
        armor_plate(s,jade if j!=2 else white,z,z+1.04,x0,.266,w,h,.347,.066)
        armor_plate(s,gold,z+.027,z+.128,x0,.272,w*1.009,h*1.012,.347,.066,.013)
        # Chevron shaped slots in the spinal armour.
        for v in (-1,1):
            pipe(dark,[(s*(x0+v*.088),1.349+j*.01,z+.156,.042),
                       (s*(x0+v*.427),1.25+j*.008+v*.031,z+.38,.046),
                       (s*(x0+v*.611),1.118+v*.044,z+.577,.032)],6)
    # Canted downturned cowling, twin projecting horns and forward compressor grille.
    shell(dark,[(2.65,x,.024,.82,.497),(3.58,x,.02,1.016,.724),
                (4.83,x,.19,1.098,.83),(5.6,x,.229,1.018,.768),
                (5.88,x,.286,.931,.693)],32,.55)
    shell(jade,[(4.35,x,.28,1.061,.848),(4.67,x,.28,1.146,.966),
                (5.214,x,.25,1.155,.918),(5.775,x,.219,1.064,.838),
                (5.94,x,.23,.988,.818),(6.041,x,.23,.908,.761),
                (6.044,x,.23,.827,.671),(5.818,x,.23,.822,.662)],36,.589,closed=True)
    shell(gold,[(5.935,x,.23,.999,.823),(6.018,x,.23,.946,.795),
                (6.057,x,.23,.904,.759),(6.055,x,.23,.846,.698),
                (6.015,x,.23,.817,.656),(5.955,x,.23,.868,.652)],32,.589,closed=True)
    for j in range(-6,7):
        h = .09*j
        w = .813*(1-abs(j/8)**3.6)**.34
        pipe(metal if j%3 else gold,[(x-w,.229+h,5.912,.028),
                                    (x,.229+h,5.993,.036),
                                    (x+w,.229+h,5.912,.028)],6)
    # Scalloped, riveted inspection hatch, recessed louvres and dual paint bands.
    shell(dark,[(4.71,x,1.172,.296,.071),(4.785,x,1.183,.447,.083),
                (5.428,x,1.051,.39,.099),(5.65,x,1.008,.233,.091)],24,.59)
    for j in range(5):
        z=4.83+.127*j
        y=1.265-.022*j
        rail(metal,[(z,x,y,.347,.026),(z+.059,x,y+.036,.348,.026)])
    for j in (-1,1):
        pipe(gold,[(x+j*.48,1.191,4.647,.034),(x+j*.516,1.142,5.181,.033),
                   (x+j*.397,1.035,5.824,.032)])
        shell(dark,[(4.72,x+j*1.109,.221,.053,.297),(4.86,x+j*1.123,.226,.06,.318),
                    (5.361,x+j*1.082,.249,.062,.306),(5.594,x+j*1.063,.239,.062,.224)],16,.64)
        for k in range(6):
            z=4.836+k*.119
            dx=1.188-k*.009
            pipe(metal if k!=2 else gold,[(x+j*dx,.004,z,.024),
                                        (x+j*(dx+.012),.279,z+.046,.023),
                                        (x+j*(dx-.012),.503,z+.071,.02)],6)
        for k in range(5):
            z=4.67+k*.253
            y=1.156-k*.033
            pipe(dark,[(x+j*.576,y-.111,z,.043),(x+j*.581,y+.021,z+.003,.044)],8)
    for z,w,h,c in [(5.628,1.103,.873,white),(5.766,1.081,.849,dark),
                    (5.824,1.056,.848,gold)]:
        d=.102 if c==white else .033
        shell(c,[(z,x,.226,w,h),(z+d,x,.226,w-d*.171,h-d*.109),
                 (z+d,x,.226,w-.096,h-.085),(z,x,.226,w-.09,h-.088)],36,.589,closed=True)
    for v in (-1,1):
        shell(jade,[(3.403,x+v*.78,-.23,.242,.286),
                    (4.028,x+v*.821,-.372,.312,.301),
                    (5.74,x+v*.913,-.414,.24,.243),
                    (6.23,x+v*.916,-.347,.15,.13),
                    (6.462,x+v*.949,-.203,.043,.026)],16,.62,v*-.165)
        pipe(gold,[(x+v*.965,-.641,4.22,.056),(x+v*1.02,-.583,5.731,.044),
                   (x+v*.978,-.352,6.21,.031),(x+v*.946,-.222,6.46,.024)])
        pipe(amber,[(x+v*.974,-.145,5.718,.044),(x+v*1.014,-.202,5.994,.042),
                    (x+v*.964,-.21,6.315,.026)])
    # Hooked dorsal saber and open support wing. A tall outboard tip gives
    # the machine its characteristic four-prong silhouette in chase view.
    shell(jade,[(.085,s*3.656,1.434,.038,.046),(.262,s*3.608,1.301,.074,.132),
                (.963,s*3.458,.978,.129,.339),(1.823,s*3.409,.866,.153,.38),
                (2.856,s*3.449,.684,.122,.299),(4.454,s*3.573,.481,.103,.101)],
          20,.53,s*.455)
    shell(white,[(.047,s*3.662,1.432,.029,.032),(.289,s*3.676,1.403,.087,.055),
                 (1.022,s*3.61,1.274,.105,.062),(2.12,s*3.532,1.149,.092,.061),
                 (3.92,s*3.583,.639,.062,.059)],14,.69,s*.265)
    pipe(gold,[(s*3.634,1.392,.102,.053),(s*3.39,.82,.769,.063),
               (s*3.131,.511,1.358,.089)])
    pipe(metal,[(s*3.565,1.248,.261,.065),(s*3.38,.814,.794,.081)])
    pipe(amber,[(s*3.648,1.381,.03,.042),(s*3.56,1.192,.287,.038)])
    pipe(dark,[(s*3.613,1.338,.124,.045),(s*3.46,.981,.454,.066),
               (s*3.394,.834,.772,.073),(s*3.311,.597,1.102,.086)])
    for k in range(4):
        z=.44+k*.178
        w=3.566-.037*k
        h=1.36-.025*k
        pipe(metal,[(s*(w+.064),h,z,.029),(s*w,h-.114,z+.115,.034),
                    (s*(w-.104),h-.31,z+.177,.025)],6)
    shell(dark,[(1.102,s*3.497,.807,.152,.313),(1.732,s*3.475,.771,.198,.32),
                (2.529,s*3.453,.665,.202,.311)],16,.675,s*.179)
    pipe(gold,[(s*3.571,.503,1.033,.042),(s*3.701,.447,1.483,.048),
               (s*3.662,.304,2.581,.044),(s*3.507,.211,3.531,.041)])
    for j in range(7):
        z = 1.153+j*.181
        y = 1.158-j*.027
        pipe(metal,[(s*3.588,y,z,.04),(s*3.69,y-.533,z+.164,.042)],6)
    # Service lines cross the outer armour, each with paired clamp blocks.
    for j in (-1,1):
        pipe(gold if j>0 else metal,[(x+j*.638,.475,1.337,.035),
             (x+j*.86,.593,1.72,.043),(x+j*1.012,.579,2.473,.042),
             (x+j*1.088,.651,3.727,.038),(x+j*1.023,.596,4.987,.035)])
        for k in range(3):
            z=2.3+k*.656
            pipe(dark,[(x+j*(.994+k*.035),.578+k*.014,z,.077),
                       (x+j*(1.012+k*.035),.592+k*.014,z+.091,.078)])
    # Fork underneath the booster.
    shell(metal,[(.261,s*3.51,-.717,.032,.031),(.83,s*3.281,-.524,.107,.053),
                 (1.96,s*3.208,-.45,.155,.117),(3.965,s*3.381,-.293,.116,.136)],16,.51,-s*.4)
    pipe(amber,[(s*3.531,-.698,.262,.026),(s*3.385,-.573,.687,.031)])
    # Arc generator and articulating steering yoke.
    pipe(dark,[(x-s*.56,.33,3.56,.395),(x-s*1.111,.33,3.56,.335)],20)
    for a,b,r,m in [(.893,1.045,.359,gold),(1.092,1.132,.315,metal),
                    (1.116,1.182,.276,dark),(1.18,1.23,.227,ion)]:
        pipe(m,[(x-s*a,.33,3.56,r),(x-s*b,.33,3.56,r*.976)],20)
    pipe(metal,[(s*1.79,.431,2.446,.156),(s*1.486,.294,1.921,.124),
                (s*1.442,.211,1.584,.128)])
    pipe(gold,[(s*1.463,.254,1.789,.166),(s*1.413,.172,1.405,.156)])
    for j in (-1,1):
        pipe(dark,[(s*1.446,.211+j*.111,1.631,.068),(s*1.26,.11+j*.194,.816,.061),
                   (s*1.072,-.109+j*.197,-.463,.06),(s*.686,.02+j*.135,-1.542,.079)])
    pipe(gold,[(s*1.417,.211,1.594,.067),(s*1.262,.11,.806,.06),
               (s*1.067,-.109,-.468,.056),(s*.677,.011,-1.538,.073)])
    pipe(metal,[(s*1.118,-.087,-.332,.108),(s*.924,-.071,-.894,.124)])
    for j in range(3):
        pipe(dark,[(s*(1.029-.062*j),-.072,-.541-.18*j,.136),
                   (s*(1.003-.062*j),-.072,-.617-.18*j,.136)])


def cockpit():
    exhaust(0,-.04,-3.579,.445)
    shell(dark,[(-3.489,0,-.06,.434,.417),(-3.151,0,-.074,.534,.49),
                (-2.68,0,-.083,.691,.562),(-1.482,0,-.075,.783,.534),
                (-.741,0,-.061,.676,.478),(.288,0,.034,.346,.229),
                (.988,0,.06,.08,.061)],36,.747)
    shell(jade,[(-3.357,0,.178,.401,.221),(-3.185,0,.142,.566,.376),
                (-2.93,0,.134,.702,.489),(-2.24,0,.143,.776,.579),
                (-1.62,0,.116,.803,.548),(-1.062,0,.111,.756,.441),
                (-.465,0,.062,.62,.329),(.435,0,.028,.36,.252),
                (1.131,0,.036,.061,.063)],40,.776)
    shell(gold,[(-2.538,0,.367,.549,.342),(-2.212,0,.387,.668,.486),
                (-1.646,0,.456,.676,.499),(-.618,0,.306,.587,.314),
                (.191,0,.211,.317,.146),(.608,0,.144,.101,.062)],32,.82)
    shell(glass,[(-2.391,0,.501,.438,.281),(-2.065,0,.487,.577,.477),
                 (-1.716,0,.492,.625,.573),(-1.36,0,.482,.624,.557),
                 (-1.07,0,.446,.604,.511),(-.742,0,.415,.573,.443),
                 (-.27,0,.337,.469,.328),(.361,0,.204,.238,.167),
                 (.684,0,.158,.041,.063)],40,.87)
    for z,y,w,h in [(-1.716,.492,.625,.573),(-.742,.415,.573,.443)]:
        # Pressure hoop cross-sections sweep over the smoked canopy.
        sections=[]
        for i in range(21):
            a=pi*i/20
            x=(w+.002)*power(cos(a),.87)
            height=y+(h+.01)*power(sin(a),.87)
            sections.append([(x+cos(k*tau/8)*.028*cos(a),height+cos(k*tau/8)*.028*sin(a),
                              z+sin(k*tau/8)*.028) for k in range(8)])
        loft(dark,sections,True)
    # Sculpted spine behind the canopy, pinstriped memorial plate.
    shell(jade,[(-3.436,0,.29,.28,.127),(-3.265,0,.31,.402,.24),
                 (-2.876,0,.463,.522,.344),(-2.311,0,.553,.546,.484),
                 (-2.147,0,.573,.486,.496),(-2.049,0,.633,.431,.374)],28,.658)
    rail(dark,[(-3.293,0,.446,.237,.137),(-3.015,0,.617,.366,.18),
               (-2.283,0,.906,.381,.188),(-2.21,0,.885,.357,.166)])
    for j in range(3):
        z=-3.266+j*.098
        rail(metal,[(z,0,.609+j*.064,.211+j*.017,.023),
                    (z+.048,0,.666+j*.064,.223+j*.017,.029)])
    # Large 09 in an original chamfered race stencil.
    def mark(u,v,w,h):
        rail(white,[(z,u,.977+(z+2.605)*.406,w,.014)
                    for z in (-2.605+v-h,-2.605+v+h)])
    for center in (-.155,.155):
        for v in (-.235,.235):
            mark(center,v,.126,.033)
        mark(center-.095,0,.036,.231)
        if center>0:
            mark(center+.095,0,.036,.231)
        else:
            mark(center+.095,.117,.036,.107)
            mark(center,.012,.122,.032)
    for s in (-1,1):
        # Swept ribs stride over a strip of recessed heat exchangers.
        shell(dark,[(-3.369,s*.622,-.157,.144,.195),(-3.182,s*.751,-.097,.221,.283),
                    (-2.552,s*.786,-.082,.259,.359),(-1.64,s*.688,.044,.261,.251),
                    (-.879,s*.576,.079,.194,.104)],24,.712)
        for j in range(6):
            z = -3.259+j*.142
            y = .037+.042*j
            shell(metal,[(z,s*.74,y,.206,.087),(z+.041,s*.756,y+.048,.222,.095),
                         (z+.071,s*.731,y+.045,.191,.103)],12,.584)
        pipe(gold,[(s*.469,-.142,-3.321,.061),(s*.912,-.179,-3.319,.052),
                   (s*1.01,-.156,-2.827,.057),(s*.879,.144,-1.836,.056)])
        pipe(amber,[(s*.512,-.147,-3.394,.035),(s*.802,-.153,-3.403,.041),
                    (s*.925,-.112,-3.233,.039)])
        # V-tail split into an open work truss and two distinct swept planes.
        shell(jade,[(-3.51,s*1.342,.713,.043,.083),(-3.342,s*1.294,.637,.094,.174),
                    (-3.07,s*1.178,.52,.126,.291),(-2.713,s*1.038,.417,.154,.281),
                    (-2.012,s*.842,.278,.139,.183),(-1.056,s*.641,.184,.122,.087)],
              20,.58,s*.669)
        shell(gold,[(-3.537,s*1.385,.789,.042,.051),(-3.309,s*1.401,.806,.063,.052),
                    (-2.79,s*1.217,.692,.081,.059),(-1.85,s*.91,.419,.068,.046)],
              14,.622,s*.43)
        pipe(amber,[(s*1.379,.755,-3.55,.042),(s*1.185,.493,-3.37,.052),
                    (s*1.034,.362,-3.196,.046)])
        pipe(dark,[(s*1.294,.666,-3.435,.062),(s*1.08,.452,-2.78,.06),
                   (s*.773,.239,-1.962,.058)])
        for k in range(4):
            z=-3.378+k*.154
            shell(white if k==0 else metal,
                  [(z,s*(1.287-k*.062),.633-k*.053,.112,.189),
                   (z+.036,s*(1.278-k*.062),.626-k*.053,.115,.201)],12,.58,s*.667)
        pipe(metal,[(s*.748,-.139,-3.21,.057),(s*1.071,.014,-3.051,.049),
                    (s*1.215,.366,-3.012,.045)])
        pipe(dark,[(s*1.097,.053,-3.035,.073),(s*1.18,.284,-3.009,.067)])
        # Spine contour follows the scalloped rear fender.
        pipe(gold,[(s*.319,.371,-3.417,.034),(s*.493,.542,-2.967,.048),
                   (s*.532,.735,-2.379,.037),(s*.429,.816,-2.122,.036)])
        pipe(metal,[(s*.499,.207,-3.254,.062),(s*.578,.39,-2.731,.073),
                    (s*.679,.411,-1.865,.059),(s*.682,.329,-1.127,.046)])
        # Upper canopy rail.
        pipe(dark,[(s*.446,.749,-2.168,.046),(s*.586,.679,-1.689,.045),
                   (s*.555,.574,-.778,.039),(s*.4,.411,-.078,.031),
                   (s*.12,.218,.549,.022)])
        shell(white,[(-1.651,s*.771,.118,.154,.161),(-1.217,s*.771,.119,.162,.159),
                     (-.613,s*.643,.164,.136,.133),(.257,s*.372,.163,.113,.087),
                     (.958,s*.12,.11,.054,.041)],16,.724)
        pipe(gold,[(s*.704,.127,-1.481,.143),(s*.958,-.039,-.764,.151)])
        pipe(amber,[(s*.845,.039,-1.004,.161),(s*.911,-.006,-.874,.158)])
        # Backlit instrument pod flanking the thruster.
        ring(dark,s*.549,-.069,[(-3.457,.1),(-3.434,.14),(-3.223,.169)],16)
        ring(amber,s*.549,-.069,[(-3.474,.079),(-3.44,.098)],16)
        ring(metal,s*.549,-.069,[(-3.479,.028),(-3.47,.041)],12)


for side in (-1,1):
    claw(side)
cockpit()


def abrasion():
    """Stamp directional paint breaks on exposed fairing edges before baking AO."""
    rng = Random(1395)
    for m in (jade,white,gold):
        for f in faces[m]:
            if len(f)!=4:
                continue
            a,b,c,d = [Vector(vertices[m][v]) for v in f]
            if (b-a).length>(d-a).length:
                b,d=d,b
            width,length=(b-a).length,(d-a).length
            if width<.045 or length<.122 or rng.random()>.121:
                continue
            n=(b-a).cross(d-a).normalized()
            if abs(n.z)<.36 and abs(n.x)<.41:
                continue
            u=rng.uniform(.04,.75)
            v=rng.uniform(.03,.21)
            du=min(.21,rng.uniform(.012,.042)/width)
            dv=min(.44,rng.uniform(.021,.154)/length)
            outline=[(u,v),(u+du*.9,v+.05*dv),(u+du,v+dv*.49),
                     (u+.7*du,v+dv),(u+.19*du,v+.58*dv)]
            stamp=[a.lerp(b,x).lerp(d.lerp(c,x),y) for x,y in outline]
            loft(metal if rng.random()<.68 else dark,
                 [[(p.x,p.z,-p.y) for p in (q+n*offset for q in stamp)]
                  for offset in (-.004,.004)])


abrasion()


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
    for name in (white,jade,dark,metal,gold):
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
out = Path(__file__).resolve().parents[1] / "public" / "vehicles" / "mantis.glb"
out.parent.mkdir(exist_ok=True,parents=True)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_yup=True,
                          export_animations=False, export_texcoords=False,
                          export_vertex_color='ACTIVE')
print(out, out.stat().st_size, 'bytes')
if "--source" in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index('--source')+1]).resolve()))
