#!/usr/bin/env python3
"""Validate a PCP/Bambu/Orca multi-plate 3MF against the active bed polygon.

The validator resolves Production Extension external model references (p:path),
component transforms, build transforms, native plate membership and assemble
transforms. Bed width/depth and the min-X/min-Y origin are explicit inputs; never
assume a 256/270 mm bed starts at (0, 0).
"""
from __future__ import annotations
import argparse
import json
import math
import zipfile
import xml.etree.ElementTree as ET
from pathlib import PurePosixPath

CORE = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02'
PROD = 'http://schemas.microsoft.com/3dmanufacturing/production/2015/06'
REL = 'http://schemas.openxmlformats.org/package/2006/relationships'
MARGIN_DEFAULT = 8.0
IDENTITY = [1,0,0,0,1,0,0,0,1,0,0,0]

def matrix12(value: str | None, label: str) -> list[float]:
    if not value:
        return IDENTITY.copy()
    try:
        vals = [float(x) for x in value.split()]
    except ValueError as exc:
        raise SystemExit(f'{label}: malformed transform ({exc})') from exc
    if len(vals) != 12 or not all(math.isfinite(x) for x in vals):
        raise SystemExit(f'{label}: transform must contain 12 finite values')
    return vals

def rows_from_3mf_matrix(v: list[float]) -> list[list[float]]:
    # Matches Bambu's bbs_get_transform_from_3mf_specs_string(): read 4x3,
    # then transpose it to a 3x4 affine matrix.
    return [
        [v[0], v[3], v[6], v[9]],
        [v[1], v[4], v[7], v[10]],
        [v[2], v[5], v[8], v[11]],
    ]

def apply_matrix(point: tuple[float,float,float], v: list[float]) -> tuple[float,float,float]:
    m = rows_from_3mf_matrix(v)
    x,y,z = point
    return tuple(m[r][0]*x + m[r][1]*y + m[r][2]*z + m[r][3] for r in range(3))

def transform_bbox(bounds, matrix):
    lo, hi = bounds
    points = [apply_matrix((x,y,z), matrix)
              for x in (lo[0],hi[0])
              for y in (lo[1],hi[1])
              for z in (lo[2],hi[2])]
    return ([min(p[a] for p in points) for a in range(3)],
            [max(p[a] for p in points) for a in range(3)])

def metadata_map(node: ET.Element) -> dict[str,str]:
    return {item.attrib.get('key',''): item.attrib.get('value','')
            for item in node.findall('metadata')}

def normalise_zip_path(path: str) -> str:
    value = path.replace('\\','/').lstrip('/')
    parts=[]
    for part in PurePosixPath(value).parts:
        if part in ('', '.'):
            continue
        if part == '..':
            if not parts: raise SystemExit(f'External 3MF path escapes package: {path}')
            parts.pop()
        else: parts.append(part)
    return '/'.join(parts)

def direct_mesh_bounds(obj: ET.Element):
    mesh = obj.find(f'{{{CORE}}}mesh')
    if mesh is None: return None
    vertices = mesh.find(f'{{{CORE}}}vertices')
    if vertices is None: return None
    pts=[]
    for node in vertices.findall(f'{{{CORE}}}vertex'):
        try: pts.append((float(node.attrib['x']),float(node.attrib['y']),float(node.attrib['z'])))
        except (KeyError,ValueError): raise SystemExit(f"Object {obj.get('id')}: invalid vertex")
    if not pts: return None
    return ([min(p[a] for p in pts) for a in range(3)],
            [max(p[a] for p in pts) for a in range(3)])

def merge_bounds(a,b):
    if a is None: return ([*b[0]],[*b[1]])
    return ([min(a[0][i],b[0][i]) for i in range(3)],
            [max(a[1][i],b[1][i]) for i in range(3)])

def object_table(root: ET.Element, label: str):
    resources = root.find(f'{{{CORE}}}resources')
    if resources is None: raise SystemExit(f'{label}: missing resources')
    return {int(obj.attrib['id']):obj for obj in resources.findall(f'{{{CORE}}}object')}

def resolve_object_bounds(object_id, table, archive, external_tables, active=None):
    active = set() if active is None else active
    if object_id in active: raise SystemExit(f'Cyclic component reference for object {object_id}')
    if object_id not in table: raise SystemExit(f'Missing component object {object_id}')
    active.add(object_id)
    obj = table[object_id]
    bounds = direct_mesh_bounds(obj)
    components = obj.find(f'{{{CORE}}}components')
    if components is not None:
        for comp in components.findall(f'{{{CORE}}}component'):
            child_id = int(comp.attrib['objectid'])
            path = comp.attrib.get(f'{{{PROD}}}path')
            child_table = table
            if path:
                path = normalise_zip_path(path)
                if path not in archive.namelist(): raise SystemExit(f'External model file not found: {path}')
                if path not in external_tables:
                    try: external_root = ET.fromstring(archive.read(path))
                    except ET.ParseError as exc: raise SystemExit(f'{path}: invalid XML: {exc}') from exc
                    external_tables[path] = object_table(external_root, path)
                child_table = external_tables[path]
            child_bounds = resolve_object_bounds(child_id, child_table, archive, external_tables, active)
            if child_bounds is not None:
                comp_matrix = matrix12(comp.attrib.get('transform'), f'component {child_id} of object {object_id}')
                bounds = merge_bounds(bounds, transform_bbox(child_bounds, comp_matrix))
    active.remove(object_id)
    return bounds

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('project')
    ap.add_argument('--bed-size-mm',type=float,default=270.0,help='fallback square bed size (default: 270 mm)')
    ap.add_argument('--bed-width-mm',type=float,help='active bed width in mm')
    ap.add_argument('--bed-depth-mm',type=float,help='active bed depth in mm')
    ap.add_argument('--bed-min-x',type=float,default=0.0,help='min-X origin from active printable_area (default: 0)')
    ap.add_argument('--bed-min-y',type=float,default=0.0,help='min-Y origin from active printable_area (default: 0)')
    ap.add_argument('--margin-mm',type=float,default=MARGIN_DEFAULT)
    ap.add_argument('--allow-project-settings',action='store_true',help='do not require project_settings.config to be {}')
    args=ap.parse_args()
    width=args.bed_width_mm if args.bed_width_mm is not None else args.bed_size_mm
    depth=args.bed_depth_mm if args.bed_depth_mm is not None else args.bed_size_mm
    if not all(math.isfinite(x) and 50 <= x <= 2000 for x in (width,depth)):
        raise SystemExit('Bed width/depth must each be between 50 and 2000 mm')
    if not all(math.isfinite(x) for x in (args.bed_min_x,args.bed_min_y)):
        raise SystemExit('Bed min-X/min-Y must be finite')
    if not math.isfinite(args.margin_mm) or args.margin_mm < 0 or args.margin_mm*2 >= min(width,depth):
        raise SystemExit('Invalid safety margin')

    with zipfile.ZipFile(args.project) as archive:
        bad=archive.testzip()
        if bad: raise SystemExit(f'ZIP CRC error: {bad}')
        names=set(archive.namelist())
        for name in ('3D/3dmodel.model','Metadata/model_settings.config'):
            if name not in names: raise SystemExit(f'Missing 3MF entry: {name}')
        try:
            config=ET.fromstring(archive.read('Metadata/model_settings.config'))
            root=ET.fromstring(archive.read('3D/3dmodel.model'))
        except ET.ParseError as exc: raise SystemExit(f'Invalid 3MF XML: {exc}') from exc
        if not args.allow_project_settings and 'Metadata/project_settings.config' in names:
            settings=archive.read('Metadata/project_settings.config').strip()
            if settings != b'{}': raise SystemExit('project_settings.config is not {}; it may override active printer/filament profiles')

        plate_map={}; plate_names={}; plate_counts={}
        for plate in config.findall('plate'):
            info=metadata_map(plate)
            if not info.get('plater_id'): raise SystemExit('Plate without plater_id')
            pid=int(info['plater_id']); plate_names[pid]=info.get('plater_name') or f'Plate {pid}'
            count=0
            for instance in plate.findall('model_instance'):
                im=metadata_map(instance)
                if 'object_id' not in im or 'instance_id' not in im: raise SystemExit(f'Plate {pid}: incomplete model_instance')
                oid,iid=int(im['object_id']),int(im['instance_id'])
                if iid != 0 or oid in plate_map: raise SystemExit(f'Duplicate/unsupported instance: object={oid}, instance={iid}')
                plate_map[oid]=pid;count+=1
            plate_counts[pid]=count
        if not plate_map or any(c==0 for c in plate_counts.values()): raise SystemExit('One or more declared plates are empty')

        root_table=object_table(root,'3D/3dmodel.model')
        build_node=root.find(f'{{{CORE}}}build')
        if build_node is None: raise SystemExit('Root model has no build element')
        build={}
        for item in build_node.findall(f'{{{CORE}}}item'):
            oid=int(item.attrib['objectid'])
            if oid in build: raise SystemExit(f'Duplicate build item {oid}')
            build[oid]=matrix12(item.attrib.get('transform'),f'build item {oid}')
        if set(build)!=set(plate_map): raise SystemExit(f'Build/plate map mismatch: build={sorted(build)}, plate={sorted(plate_map)}')

        assemble_node=config.find('assemble')
        if assemble_node is None: raise SystemExit('Project has no assemble entries')
        assemble={}
        for node in assemble_node.findall('assemble_item'):
            oid=int(node.attrib['object_id']);iid=int(node.attrib['instance_id'])
            mat=matrix12(node.attrib.get('transform'),f'assemble item {oid}')
            offset=[float(x) for x in node.attrib.get('offset','0 0 0').split()]
            if iid!=0 or len(offset)!=3 or any(abs(x)>1e-6 for x in offset) or oid in assemble:
                raise SystemExit(f'Invalid assemble item for object {oid}')
            assemble[oid]=mat
        if set(assemble)!=set(build): raise SystemExit('Build and assemble object sets differ')
        for oid in build:
            if any(abs(a-b)>1e-6 for a,b in zip(build[oid],assemble[oid])):
                raise SystemExit(f'Object {oid}: build and assemble transforms differ')

        external_tables={}
        columns=math.ceil(math.sqrt(max(plate_counts)))
        step_x=width*1.2;step_y=depth*1.2
        plate_bounds={pid:{'lo':[math.inf]*3,'hi':[-math.inf]*3,'objects':[]} for pid in plate_counts}
        for oid in sorted(build):
            pid=plate_map[oid]
            bounds=resolve_object_bounds(oid,root_table,archive,external_tables)
            if bounds is None: raise SystemExit(f'Root object {oid} has no mesh geometry')
            world=transform_bbox(bounds,build[oid])
            idx=pid-1;grid_x=(idx%columns)*step_x;grid_y=-(idx//columns)*step_y
            bed_origin=(args.bed_min_x+grid_x,args.bed_min_y+grid_y,0.0)
            local_lo=[world[0][a]-bed_origin[a] for a in range(3)]
            local_hi=[world[1][a]-bed_origin[a] for a in range(3)]
            if (local_lo[0] < args.margin_mm-1e-3 or local_lo[1] < args.margin_mm-1e-3 or
                local_hi[0] > width-args.margin_mm+1e-3 or local_hi[1] > depth-args.margin_mm+1e-3 or local_lo[2] < -1e-3):
                raise SystemExit(f'Object {oid}, {plate_names[pid]}: bed-local bbox {local_lo}..{local_hi} outside safe area')
            b=plate_bounds[pid];b['objects'].append(oid)
            for axis in range(3): b['lo'][axis]=min(b['lo'][axis],local_lo[axis]);b['hi'][axis]=max(b['hi'][axis],local_hi[axis])
            print(f"object {oid}: {plate_names[pid]} XY {local_lo[0]:.3f}..{local_hi[0]:.3f}, {local_lo[1]:.3f}..{local_hi[1]:.3f} mm")

        print(f'PASS: {len(build)} objects / {len(plate_counts)} plates; bed {width:g}×{depth:g} mm; origin ({args.bed_min_x:g},{args.bed_min_y:g}); stride {step_x:g}×{step_y:g} mm; margin {args.margin_mm:g} mm')
        for pid,b in sorted(plate_bounds.items()):
            print(f"PLATE {pid} {plate_names[pid]} objects={b['objects']} X={b['lo'][0]:.3f}..{b['hi'][0]:.3f} Y={b['lo'][1]:.3f}..{b['hi'][1]:.3f} Z={b['lo'][2]:.3f}..{b['hi'][2]:.3f}")
        print(f'PASS: {sum(len(v) for v in external_tables.values())} external model resources; {len(assemble)} matching assemble transforms')
        if '3D/Objects/object_1.model' in names:
            print('PASS: Production Extension external model was resolved and its mesh bounds included')
        if not args.allow_project_settings: print('PASS: project_settings.config remains {}')

if __name__=='__main__': main()
