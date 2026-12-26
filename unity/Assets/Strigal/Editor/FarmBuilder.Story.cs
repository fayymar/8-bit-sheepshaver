using Strigal.Core;
using Strigal.World;
using UnityEngine;

namespace Strigal.EditorTools
{
    /// <summary>Помещение №7 изнутри, скамейка у сарая и места съёмки эпилогов. Всё собрано из простых форм, модели временные.</summary>
    public static partial class FarmBuilder
    {
        static readonly Vector3 RoomAt = new Vector3(0, -40, 0);
        static StoryStage story;
        static RoomSeven seven;

        static RoomStation Usable(Transform t, string id, Vector3 center, Vector3 size)
        {
            Solid(t, center, size);
            var s = StationOn<RoomStation>(t, id);
            s.room = seven;
            return s;
        }

        /// <summary>Носок носком вперёд (−Z), высотой около 1.</summary>
        static Transform Sock(Transform parent, Vector3 pos, float yaw, float scale, Material body, Material cuff)
        {
            var t = Group("Sock", parent, pos, yaw);
            t.localScale = Vector3.one * scale;
            Box("Leg", t, new Vector3(0, 0.62f, 0.1f), new Vector3(0.34f, 0.7f, 0.34f), body, false);
            Box("Foot", t, new Vector3(0, 0.17f, -0.14f), new Vector3(0.34f, 0.34f, 0.82f), body, false);
            Box("Heel", t, new Vector3(0, 0.16f, 0.24f), new Vector3(0.36f, 0.3f, 0.12f), cuff, false);
            Box("Toe", t, new Vector3(0, 0.16f, -0.52f), new Vector3(0.36f, 0.3f, 0.12f), cuff, false);
            Box("Cuff", t, new Vector3(0, 1.0f, 0.1f), new Vector3(0.38f, 0.14f, 0.38f), cuff, false);
            return t;
        }

        /// <param name="lobby">Тамбур за дверью №7: оттуда вход, туда же возврат.</param>
        static void StoryRoom(Transform farm, Transform lobby)
        {
            seven = root.gameObject.AddComponent<RoomSeven>();
            seven.root = root;
            var wall = Mat("RoomWall", 0x6F7B86); var floor = Mat("RoomFloor", 0x4A5058); var screen = Lamp("RoomScreen", 0x7FD6A0); var white = Mat("SockWhite", 0xF7F4EC); var red = Mat("SockRed", 0xB8402F); var yellow = Mat("RoomYellow", 0xE8B53A);

            // вход в тамбуре: внутренняя дверь на задней стене
            var enter = Group("InnerDoor", lobby, new Vector3(0, 0, 1.5f));
            Box("Leaf", enter, new Vector3(0, 1.05f, 0), new Vector3(1.3f, 2.1f, 0.06f), teal, false);
            Box("Gap", enter, new Vector3(0, 1.05f, -0.035f), new Vector3(0.03f, 2.1f, 0.02f), dark, false);
            Shape("Lamp", blob, enter, new Vector3(0, 2.3f, -0.03f), Vector3.one * 0.16f, Lamp("LampWork", 0x6FCF5B));
            Usable(enter, RoomIds.Enter, new Vector3(0, 1.05f, 0), new Vector3(1.3f, 2.1f, 0.1f));
            seven.outside = Group("Outside", lobby, new Vector3(0, 0.05f, 0.2f), 180);

            var t = Group("RoomInterior", farm, RoomAt);
            seven.interior = t.gameObject;
            seven.inside = Group("Inside", t, new Vector3(0, 0.05f, -2.4f));
            Box("Floor", t, new Vector3(0, -0.25f, 0), new Vector3(10.4f, 0.5f, 8.4f), floor);
            Box("Ceiling", t, new Vector3(0, 4.1f, 0), new Vector3(10.4f, 0.2f, 8.4f), floor);
            foreach (var s in new[] { -1, 1 })
            {
                Box("WallX", t, new Vector3(5.1f * s, 2, 0), new Vector3(0.2f, 4, 8.4f), wall);
                Box("WallZ", t, new Vector3(0, 2, 4.1f * s), new Vector3(10.4f, 4, 0.2f), wall);
                Box("Trim", t, new Vector3(4.98f * s, 0.9f, 0), new Vector3(0.04f, 0.1f, 8), yellow, false);
                Box("Tube", t, new Vector3(2.4f * s, 3.94f, 0.4f), new Vector3(0.3f, 0.08f, 3.4f), Lamp("RoomTube", 0xFFF3D2), false);
            }
            Box("Trim", t, new Vector3(0, 0.9f, 3.98f), new Vector3(10, 0.1f, 0.04f), yellow, false);
            var lamp = Group("Light", t, new Vector3(0, 3.5f, -0.2f)).gameObject.AddComponent<Light>();
            lamp.type = LightType.Point; lamp.range = 13; lamp.intensity = 14; lamp.color = new Color(1f, 0.95f, 0.85f);

            // изделие №1
            var giant = Sock(t, new Vector3(-3.6f, 0, 2.7f), 25, 2.9f, wool, red);
            Solid(giant, new Vector3(0, 0.5f, -0.1f), new Vector3(0.5f, 1.1f, 0.95f));
            Box("Stand", t, new Vector3(-3.6f, 0.03f, 2.5f), new Vector3(2.8f, 0.06f, 2.8f), dark, false);

            var machine = Group("Machine", t, new Vector3(0, 0, 3.2f));
            Box("Base", machine, new Vector3(0, 0.6f, 0), new Vector3(2.6f, 1.2f, 1.1f), teal, false);
            Box("Top", machine, new Vector3(0, 1.26f, 0), new Vector3(2.8f, 0.12f, 1.3f), metal, false);
            for (var i = 0; i < 12; i++) Box("Needle", machine, new Vector3(-1.1f + i * 0.2f, 1.6f, 0.1f), new Vector3(0.05f, 0.6f, 0.05f), metal, false);
            Box("Bar", machine, new Vector3(0, 1.92f, 0.1f), new Vector3(2.6f, 0.1f, 0.24f), dark, false);
            foreach (var x in new[] { -1.0f, -0.35f, 0.35f, 1.0f }) Shape("Yarn", blob, machine, new Vector3(x, 2.14f, 0.1f), Vector3.one * 0.38f, wool);
            Box("Tray", machine, new Vector3(0, 0.86f, -0.72f), new Vector3(1.3f, 0.06f, 0.5f), metal, false);
            Shape("Lamp", blob, machine, new Vector3(-1.05f, 0.95f, -0.58f), Vector3.one * 0.14f, Lamp("LampFull", 0xE0523B));
            Usable(machine, RoomIds.Machine, new Vector3(0, 1.1f, -0.1f), new Vector3(2.8f, 2.2f, 1.6f));

            var terminal = Group("Terminal", t, new Vector3(3.3f, 0, 3.3f));
            Box("Body", terminal, new Vector3(0, 0.55f, 0.1f), new Vector3(1.0f, 1.1f, 0.6f), dark, false);
            Box("Keys", terminal, new Vector3(0, 1.06f, -0.28f), new Vector3(0.9f, 0.08f, 0.36f), metal, false);
            Box("Case", terminal, new Vector3(0, 1.62f, 0.16f), new Vector3(1.24f, 0.94f, 0.4f), dark, false);
            Box("Screen", terminal, new Vector3(0, 1.64f, -0.05f), new Vector3(1.06f, 0.74f, 0.03f), Mat("RoomGlass", 0x16302A), false);
            for (var i = 0; i < 6; i++) Box("Line", terminal, new Vector3(-0.44f + LineWidth(i) / 2, 1.9f - i * 0.1f, -0.075f), new Vector3(LineWidth(i), 0.035f, 0.01f), screen, false);
            Usable(terminal, RoomIds.Terminal, new Vector3(0, 1.05f, 0), new Vector3(1.24f, 2.1f, 0.95f));

            var desk = Group("Desk", t, new Vector3(4.2f, 0, -0.6f), 90);
            Box("Top", desk, new Vector3(0, 0.78f, 0), new Vector3(1.9f, 0.08f, 0.9f), wood, false);
            foreach (var x in new[] { -0.8f, 0.8f }) Box("Side", desk, new Vector3(x, 0.37f, 0), new Vector3(0.1f, 0.74f, 0.8f), darkWood, false);
            Box("Drawer", desk, new Vector3(0.4f, 0.6f, -0.38f), new Vector3(0.66f, 0.24f, 0.1f), darkWood, false);
            Box("Knob", desk, new Vector3(0.4f, 0.6f, -0.45f), new Vector3(0.14f, 0.04f, 0.04f), metal, false);
            Box("Report", desk, new Vector3(-0.3f, 0.83f, -0.05f), new Vector3(0.34f, 0.015f, 0.46f), white, false).localRotation = Quaternion.Euler(0, 12, 0);
            Box("Lamp", desk, new Vector3(-0.78f, 1.0f, 0.2f), new Vector3(0.05f, 0.4f, 0.05f), dark, false);
            Box("Shade", desk, new Vector3(-0.68f, 1.22f, 0.12f), new Vector3(0.34f, 0.1f, 0.24f), red, false);
            Usable(desk, RoomIds.Desk, new Vector3(0, 0.6f, 0), new Vector3(1.9f, 1.2f, 0.95f));

            var breaker = Group("Switch", t, new Vector3(-4.94f, 0, -0.6f), -90);
            Box("Panel", breaker, new Vector3(0, 1.45f, 0), new Vector3(0.8f, 1.1f, 0.1f), metal, false);
            for (var i = 0; i < 4; i++) Box("Stripe", breaker, new Vector3(-0.3f + i * 0.2f, 0.98f, -0.06f), new Vector3(0.1f, 0.1f, 0.02f), i % 2 == 0 ? yellow : dark, false);
            Box("Slot", breaker, new Vector3(0, 1.5f, -0.06f), new Vector3(0.14f, 0.6f, 0.03f), dark, false);
            Box("Lever", breaker, new Vector3(0, 1.68f, -0.17f), new Vector3(0.09f, 0.09f, 0.26f), red, false);
            Box("Grip", breaker, new Vector3(0, 1.68f, -0.31f), new Vector3(0.36f, 0.1f, 0.1f), red, false);
            Usable(breaker, RoomIds.Switch, new Vector3(0, 1.45f, -0.1f), new Vector3(0.9f, 1.2f, 0.4f));

            var exit = Group("Exit", t, new Vector3(0, 0, -3.96f), 180);
            Box("Frame", exit, new Vector3(0, 1.15f, 0), new Vector3(1.5f, 2.3f, 0.08f), dark, false);
            Box("Leaf", exit, new Vector3(0, 1.05f, -0.04f), new Vector3(1.3f, 2.1f, 0.06f), teal, false);
            Shape("Lamp", blob, exit, new Vector3(0, 2.45f, -0.05f), Vector3.one * 0.16f, Lamp("LampWork", 0x6FCF5B));
            Usable(exit, RoomIds.Exit, new Vector3(0, 1.15f, -0.02f), new Vector3(1.5f, 2.3f, 0.12f));
            foreach (var (id, parent, y, z) in new[] { (RoomIds.Terminal, terminal, 2.35f, -0.1f), (RoomIds.Machine, machine, 2.62f, -0.1f), (RoomIds.Exit, exit, 2.8f, -0.05f), (RoomIds.Switch, breaker, 2.25f, -0.03f) })
                Sign(parent, id, new Vector3(0, y, z), 0, new Vector2(id == RoomIds.Machine ? 2.2f : 1.2f, 0.32f));

            StoryViews(farm, t, white, red);
            t.gameObject.SetActive(false);
        }

        static float LineWidth(int i) => new[] { 0.86f, 0.5f, 0.62f, 0.4f, 0.7f, 0.56f }[i];

        static void StoryViews(Transform farm, Transform room, Material white, Material red)
        {
            var bench = Group("Bench", farm, new Vector3(4.4f, 0, -11.9f), 180);
            Box("Seat", bench, new Vector3(0, 0.46f, 0), new Vector3(1.8f, 0.08f, 0.42f), wood);
            Box("Back", bench, new Vector3(0, 0.86f, 0.24f), new Vector3(1.8f, 0.34f, 0.06f), wood);
            foreach (var x in new[] { -0.75f, 0.75f }) Box("Leg", bench, new Vector3(x, 0.22f, 0.04f), new Vector3(0.1f, 0.44f, 0.44f), darkWood, false);

            var t = Group("StoryStage", farm, Vector3.zero);
            story = t.gameObject.AddComponent<StoryStage>();
            story.sun = RenderSettings.sun;
            story.interior = room.gameObject;
            // на лотке машины и на скамейке одна и та же пара
            Transform Pair(string name, Vector3 at, float yaw)
            {
                var p = Group(name, t, at, yaw);
                Sock(p, new Vector3(-0.09f, 0, 0), 8, 0.3f, white, white); Sock(p, new Vector3(0.09f, 0, 0), -8, 0.3f, white, white);
                p.gameObject.SetActive(false);
                return p;
            }
            var onTray = Pair("SocksOnTray", RoomAt + new Vector3(0, 0.9f, 2.5f), 60);
            var onBench = Pair("SocksOnBench", new Vector3(4.4f, 0.5f, -11.9f), 160);
            // «Рядом лежит пёс»: та же модель собаки, поза приготовлена в convert.py
            Transform Dog(string name, Vector3 at, float yaw)
            {
                var p = Group(name, t, at, yaw);
                Put(Kit("DOG-lie"), "Body", p, new Vector3(0, 0.02f, 0), 0, Vector3.one * 0.25f);
                p.gameObject.SetActive(false);
                return p;
            }
            var byFence = Dog("DogByFence", new Vector3(-4.7f, 0, -8.2f), 60);
            var byBench = Dog("DogByBench", new Vector3(4.2f, 0, -10.75f), 150);
            StoryStage.View View(string name, Vector3 from, Vector3 to, bool evening = false, Transform prop = null)
            {
                var v = Group(name, t, from);
                v.rotation = Quaternion.LookRotation(to - from);
                return new StoryStage.View { name = name, at = v, evening = evening, prop = prop != null ? prop.gameObject : null };
            }
            story.views = new[]
            {
                View("terminal", RoomAt + new Vector3(1.9f, 1.75f, 1.2f), RoomAt + new Vector3(3.1f, 1.45f, 3.3f)),
                View("machine", RoomAt + new Vector3(1.3f, 1.9f, -1.4f), RoomAt + new Vector3(-1.2f, 1.1f, 3)),
                View("switch", RoomAt + new Vector3(-2.7f, 1.7f, -1.5f), RoomAt + new Vector3(-4.9f, 1.4f, -0.4f)),
                View("desk", RoomAt + new Vector3(2.2f, 1.9f, -1.5f), RoomAt + new Vector3(4.2f, 0.7f, -0.5f)),
                View("pair", RoomAt + new Vector3(0.7f, 1.5f, 1.2f), RoomAt + new Vector3(-0.1f, 0.95f, 2.6f), false, onTray),
                View("road", new Vector3(1.6f, 2.1f, -17.5f), new Vector3(-0.4f, 1.2f, -8), true),
                View("farm", new Vector3(-0.6f, 2.6f, -4), new Vector3(-9, 0.4f, 5)),
                View("door", new Vector3(7.6f, 1.75f, -8), new Vector3(11.6f, 1.4f, -9.6f)),
                View("evening", new Vector3(-4.1f, 1.35f, -11.5f), new Vector3(-8.1f, -1.3f, -1.2f), true, byFence),
                View("bench", new Vector3(6.5f, 1.5f, -8.2f), new Vector3(4.1f, 0.35f, -11.8f), true, byBench),
                View("bench_socks", new Vector3(3.7f, 1.35f, -10.2f), new Vector3(4.5f, 0.6f, -12), true, onBench),
            };
            var eye = Group("StoryEye", t, Vector3.zero).gameObject.AddComponent<Camera>();
            eye.fieldOfView = 55; eye.nearClipPlane = 0.05f; eye.farClipPlane = 120; eye.depth = 5;
            eye.clearFlags = CameraClearFlags.SolidColor;
            eye.backgroundColor = RenderSettings.fogColor;
            eye.gameObject.SetActive(false);
            story.eye = eye;
        }
    }
}
