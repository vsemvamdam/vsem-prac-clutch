"""Build one Workshop add-on over the five stock CS2 maps."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import sys

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "tools"))
from vpk import sdk_workspace, pack_resources

def build(sdk, output, mount, extra):
    sites = json.loads((ROOT / "data/sites.json").read_text("utf8"))
    config = json.loads((ROOT / "data/release.json").read_text("utf8"))
    with tempfile.TemporaryDirectory(prefix="vsem-clutch-") as tmp:
        game = sdk_workspace(sdk, Path(tmp))
        alias = "vsem_clutch_build"
        src = game / "content/csgo_addons" / alias
        compiled = game / "game/csgo_addons" / alias
        compiled.mkdir(parents=True)
        compiler = game / "game/bin/win64/resourcecompiler.exe"
        resources = {}
        def asset(name, data, result, flags=()):
            f = src / name
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(data)
            proc = subprocess.run([compiler, "-game", game / "game/csgo", "-addon", alias, "-i", f,
                                   "-f", "-nop4", *flags], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            if proc.returncode or b"RESOURCE COMPILE ERROR" in proc.stdout:
                raise RuntimeError(proc.stdout.decode("utf8","replace")[-3500:])
            resources[result] = (compiled / result).read_bytes()
        script = "const SITES = "+json.dumps(sites,separators=(",",":"))+";\n"
        approaches=json.loads((ROOT/"data/approaches.json").read_text("utf8"))
        script += "const APPROACHES = "+json.dumps({m:d["sites"] for m,d in approaches.items()},separators=(",",":"))+";\n"
        script += "const MOUNT = "+json.dumps(mount or config["workshopId"])+";\n"
        script += "const VERSION = "+json.dumps(config["version"])+";\n"
        script += (ROOT/"scripts/clutch.js").read_text("utf8")
        if extra: script += "\n"+extra.read_text("utf-8-sig")
        asset("scripts/vsem_clutch.js",script.encode(),"scripts/vsem_clutch.vjs_c")
        for ext,folder,compiled_ext in [("css","styles","vcss_c"),("xml","layout","vxml_c")]:
            key="panorama/"+folder+"/custom_game/vsem_clutch."
            asset(key+ext,(ROOT/("ui/clutch."+ext)).read_bytes(),key+compiled_ext)
        asset("maps/vsem_clutch.vmap",(ROOT/"hammer/vsem_clutch.vmap").read_bytes(),
              "maps/vsem_clutch.vpk",("-nolightmap","-novis"))
        schema = '<!-- kv3 encoding:text:version{e21c7f3c-8a33-41c5-9977-a76d3a32aa0d} format:generic:version{7412167c-06e9-4698-aff2-e63eb59037e7} -->\n'
        listed=", ".join(json.dumps("de_"+m) for m in sites)
        resources["addoninfo.txt"]=(schema+'{ IsPlayable = true\n maps = [ '+listed+' ]\n gamemodes = [ ]\n custom_cfg = "vsem_clutch.cfg"\n}\n').encode()
        resources["cfg/vsem_clutch.cfg"]=b"sv_cheats 1\nbot_quota 0\nmp_autoteambalance 0\nmp_limitteams 0\nbot_kick\nspawn_group_load vsem_clutch\n"
        for map_id in sites:
            resources[f"cfg/maps/de_{map_id}.cfg"] = b"exec vsem_clutch.cfg\n"
        for tree in (ROOT/"ai").glob("*.kv3"):
            resources["scripts/ai/vsem_clutch/"+tree.name] = tree.read_bytes()
        for f in (ROOT/"licenses").glob("*.txt"):
            resources["licenses/"+f.name.lower()]=f.read_bytes()
        export = Path(tmp)/"packed"
        pack_resources(resources,"vsem_clutch",export)
        output.mkdir(exist_ok=True,parents=True)
        for f in export.iterdir():
            tmp_file=output/(f.name+".new")
            shutil.copyfile(f,tmp_file)
            tmp_file.replace(output/f.name)
    print(output/"vsem_clutch.vpk")

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sdk",required=True,type=Path)
    p.add_argument("--out",type=Path,default=ROOT/"out")
    p.add_argument("--local",action="store_true",help="Bind map switching to the VPK's local path")
    p.add_argument("--test-script",type=Path,help=argparse.SUPPRESS)
    a=p.parse_args();out=a.out.resolve()
    build(a.sdk.resolve(),out,(out/"vsem_clutch.vpk").as_posix() if a.local else None,a.test_script)
