const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "scripts/clutch.js"), "utf8")
  .replace('import { Instance, Entities, Console } from "cs_script/point_script";', "");
const xml = fs.readFileSync(path.join(root, "ui/clutch.xml"), "utf8");
const buttons = [...xml.matchAll(/<Button id="([^"]+)"/g)].map(match => match[1]);
const maps = { mirage: "Mirage", dust2: "Dust II", anubis: "Anubis", ancient: "Ancient", inferno: "Inferno" };

function openMenu(map, initialSave = { otherSetting: 42 }) {
  const callbacks = {}, fields = {}, hidden = {}, starts = [];
  let saved = JSON.stringify(initialSave), capture;
  const player = {
    IsConnected: () => true, IsValid: () => true, IsBot: () => false,
    GetTeamNumber: () => 2, GetPlayerSlot: () => 0, GetPlayerPawn: () => undefined
  };
  const hud = {
    SetHasClassForPlayer(slot, panel, cls, value) { if (cls === "Hidden") hidden[panel] = value; },
    SetDialogVariableStringForPlayer(slot, panel, key, value) { fields[key] = value; },
    SetInputCaptureEnabled(slot, enabled) { capture = enabled; }
  };
  const instance = {
    GetMapName: () => "de_" + map, GetGameTime: () => 5, GetAllPlayerControllers: () => [player],
    GetSaveData: () => saved, SetSaveData(data) { saved = data; }, SetNextThink() {}
  };
  for (const [, event] of source.matchAll(/Instance\.(On\w+)\(/g)) {
    instance[event] = handler => { callbacks[event] = handler; };
  }
  const engineConsole = {
    RegisterCheatCommand() {}, ServerCommand() {},
    Log(line) {
      const start = "[VSEM_CLUTCH] START ";
      if (line.startsWith(start)) starts.push(JSON.parse(line.slice(start.length)));
    }
  };
  const context = vm.createContext({
    Instance: instance, Entities: { FindByName: () => [hud] }, Console: engineConsole,
    SITES: maps, MOUNT: "3852752438", VERSION: "test"
  });
  vm.runInContext(source, context);
  vm.runInContext("tick()", context);
  return {
    fields, hidden, starts, save: () => JSON.parse(saved), capture: () => capture,
    click(buttonId) {
      assert.ok(buttons.includes(buttonId));
      callbacks.OnCustomHudClicked({ player, layout: hud, buttonId });
    },
    reopen() { callbacks.OnPlayerChat({ player, text: "!clutch" }); }
  };
}

test("the primary label is always Play and stays outside the map picker", () => {
  assert.match(xml, /<Button id="Start"[^>]*>\s*<Label[^>]*text="ИГРАТЬ \/ PLAY"/);
  assert.ok(xml.indexOf('id="Start"') < xml.indexOf('id="Maps"'));
  assert.equal(new Set(buttons).size, buttons.length);
});

for (const [map, title] of Object.entries(maps)) {
  test(title + ": one click starts a solo round", () => {
    const menu = openMenu(map);
    assert.equal(menu.capture(), true);
    assert.equal(menu.hidden.Maps, true);
    assert.equal(menu.hidden.Replay, true);
    assert.equal(menu.fields.playSite, title + " · A");
    menu.click("Start");
    assert.equal(menu.capture(), false);
    assert.equal(menu.starts.length, 1);
    assert.deepEqual({ ...menu.starts[0], seed: 0 }, { map, site: "A", role: "hold", n: 3, seed: 0 });
    menu.reopen();
    menu.click("Replay");
    assert.deepEqual(menu.starts[1], menu.starts[0]);
  });
  test(title + ": browsing any other map keeps Play on the loaded map", () => {
    for (let i = 1; i <= 4; i++) {
      const menu = openMenu(map);
      menu.click("Map");
      menu.click("Map" + i);
      menu.click("Role"); menu.click("Site"); menu.click("Count");
      const target = Object.keys(maps).filter(key => key !== map)[i - 1];
      assert.equal(menu.fields.map, title);
      assert.equal(menu.fields.playSite, title + " · B");
      assert.equal(menu.fields.command, "map de_" + target + " customgamemode=3852752438");
      assert.deepEqual(menu.save().clutchArrival, { location: target, site: "B", role: "retake", n: 4 });
      assert.equal(menu.starts.length, 0);
      menu.click("Start");
      assert.deepEqual({ ...menu.starts[0], seed: 0 }, { map, site: "B", role: "retake", n: 4, seed: 0 });
      assert.deepEqual(menu.save(), { otherSetting: 42 });
    }
  });
}

test("map travel remembers settings on arrival and cancelling clears the pending trip", () => {
  const menu = openMenu("mirage");
  menu.click("Map"); menu.click("Map1"); menu.click("Count"); menu.click("Count");
  menu.click("Close");
  const arrival = openMenu("dust2", menu.save());
  assert.equal(arrival.starts[0].map, "dust2");
  assert.equal(arrival.starts[0].n, 5);
  assert.deepEqual(arrival.save(), { otherSetting: 42 });
  menu.reopen(); menu.click("Map");
  assert.equal(menu.hidden.Maps, true);
  assert.deepEqual(menu.save(), { otherSetting: 42 });
});
