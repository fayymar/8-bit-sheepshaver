using System;
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Gameplay;
using Strigal.UI;
using Strigal.World;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace Strigal.Tests.PlayMode
{
    /// <summary>
    /// Настоящая сцена и контроллер; клавиатура и мышь — виртуальные устройства Input System.
    /// Захват курсора подменён: в batchmode окна нет. Реальный захват проверяется в сборке Web.
    /// </summary>
    public class FarmTests
    {
        sealed class FakeCursor : ICursorLock
        {
            public bool Deny;
            public bool IsLocked { get; set; }
            public void Request() => IsLocked = !Deny;
            public void Release() => IsLocked = false;
        }

        readonly InputTestFixture input = new InputTestFixture();
        Keyboard keyboard;
        Mouse mouse;
        FakeCursor cursor;
        GameRoot root;
        PlaySession session;
        PlayerController player;
        Interactor interactor;
        Hud hud;
        string dir;
        float minY;

        [UnitySetUp] public IEnumerator SetUp()
        {
            input.Setup();
            keyboard = InputSystem.AddDevice<Keyboard>();
            mouse = InputSystem.AddDevice<Mouse>();
            dir = Path.Combine(Path.GetTempPath(), "strigal-play-" + Guid.NewGuid().ToString("N"));
            GameRoot.SaveDirectoryOverride = dir;
            Time.captureDeltaTime = 1f / 60f;
            yield return SceneManager.LoadSceneAsync("Farm");
            root = UnityEngine.Object.FindFirstObjectByType<GameRoot>();
            session = UnityEngine.Object.FindFirstObjectByType<PlaySession>();
            player = UnityEngine.Object.FindFirstObjectByType<PlayerController>();
            interactor = UnityEngine.Object.FindFirstObjectByType<Interactor>();
            hud = UnityEngine.Object.FindFirstObjectByType<Hud>();
            session.CursorLock = cursor = new FakeCursor();
            minY = float.MaxValue;
            yield return null;
        }

        [UnityTearDown] public IEnumerator TearDown()
        {
            Time.captureDeltaTime = 0;
            yield return SceneManager.LoadSceneAsync("Farm"); // выгрузить сцену, пока жив тестовый ввод
            GameRoot.SaveDirectoryOverride = null;
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            input.TearDown();
        }

        Vector3 Pos => player.transform.position;

        IEnumerator Frames(int n)
        {
            for (var i = 0; i < n; i++) { yield return null; minY = Mathf.Min(minY, Pos.y); AssertNotInsideAnything(); }
        }

        /// <summary>Сердцевина тела игрока (на 6 см уже капсулы) не должна пересекать ни один твёрдый коллайдер ни в одном кадре.</summary>
        void AssertNotInsideAnything()
        {
            var hits = Physics.OverlapCapsule(Pos + Vector3.up * 0.4f, Pos + Vector3.up * 1.5f, player.Body.radius - 0.06f, ~0, QueryTriggerInteraction.Ignore);
            foreach (var h in hits) if (h != player.Body) Assert.Fail("inside " + h.name + " at " + Pos);
        }

        IEnumerator Play()
        {
            hud.PlayButton.onClick.Invoke();
            yield return Frames(5);
            Assert.AreEqual(PlayState.Playing, session.State);
        }

        /// <summary>Поворот мышью до точки прицеливания.</summary>
        IEnumerator LookAt(Vector3 target)
        {
            for (var i = 0; i < 240; i++)
            {
                var d = target - player.head.position;
                var yaw = Mathf.DeltaAngle(player.Yaw, Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg);
                var pitch = -Mathf.Atan2(d.y, new Vector2(d.x, d.z).magnitude) * Mathf.Rad2Deg - player.Pitch;
                if (Mathf.Abs(yaw) < 0.3f && Mathf.Abs(pitch) < 0.3f) { input.Set(mouse.delta, Vector2.zero); yield return Frames(1); yield break; }
                var k = 1f / (player.tuning.degreesPerPixel * root.Sensitivity);
                input.Set(mouse.delta, new Vector2(Mathf.Clamp(yaw, -8, 8), -Mathf.Clamp(pitch, -8, 8)) * k);
                yield return Frames(1);
            }
            Assert.Fail("mouse look did not reach " + target);
        }

        IEnumerator WalkTo(float x, float z)
        {
            yield return LookAt(new Vector3(x, player.head.position.y, z));
            input.Press(keyboard.wKey);
            var best = float.MaxValue;
            for (var i = 0; i < 900; i++)
            {
                yield return Frames(1);
                var d = new Vector2(x - Pos.x, z - Pos.z).magnitude;
                if (d < 0.2f || d > best + 0.02f) break;
                best = Mathf.Min(best, d);
            }
            input.Release(keyboard.wKey);
            yield return Frames(15);
            Assert.Less(new Vector2(x - Pos.x, z - Pos.z).magnitude, 0.5f, "did not reach " + x + "," + z + " from " + Pos);
        }

        IEnumerator UseAt(Vector3 aim, string stationId, string messageKey)
        {
            yield return LookAt(aim);
            yield return Frames(2);
            Assert.IsNotNull(interactor.Target, "no target for " + stationId + " at " + Pos + ", ray hits " + RayInfo());
            Assert.AreEqual(stationId, interactor.Target.stationId);
            StringAssert.StartsWith("E — ", hud.PromptText);
            yield return Tap();
            Assert.AreEqual(root.Text[messageKey], hud.ToastText);
        }

        string RayInfo() => Physics.Raycast(player.head.position, player.head.forward, out var h, 10, ~0, QueryTriggerInteraction.Collide) ? h.collider.name + " d=" + h.distance + " parent=" + h.collider.transform.parent : "nothing";

        IEnumerator Tap()
        {
            input.Press(keyboard.eKey);
            yield return Frames(2);
            input.Release(keyboard.eKey);
            yield return Frames(2);
        }

        [UnityTest] public IEnumerator Route_SpawnPenTableIntakeShopAndBack()
        {
            var spawn = Pos;
            yield return Play();
            yield return WalkTo(-3.4f, 4);
            yield return UseAt(new Vector3(-5, 0.9f, 4), StationIds.Pen, "station.pen_main.opened");
            yield return Frames(40);
            yield return WalkTo(-7.4f, 4);
            yield return WalkTo(-3.4f, 4);
            yield return WalkTo(0, 5.6f);
            yield return UseAt(new Vector3(0, 0.7f, 7), StationIds.Table, "station.table_manual_1.used");
            yield return WalkTo(0, 4);
            yield return WalkTo(9, 4.8f);
            yield return UseAt(new Vector3(9, 1, 7), StationIds.Intake, "station.intake_ak45.used");
            yield return WalkTo(5.4f, -3);
            yield return LookAt(new Vector3(7.5f, 1, -3));
            yield return Frames(2);
            Assert.AreEqual(StationIds.Shop, interactor.Target.stationId);
            yield return Tap();
            Assert.AreEqual(PlayState.Browsing, session.State);
            yield return Tap();
            Assert.AreEqual(PlayState.Playing, session.State);
            yield return WalkTo(spawn.x, spawn.z);
            Assert.Greater(minY, -0.05f, "fell through the ground");
            CollectionAssert.AreEquivalent(StationIds.All, root.Data.StationsUsed);
            CollectionAssert.AreEquivalent(StationIds.All, new SaveService(dir).Load().Data.StationsUsed, "autosave");
        }

        // старт, направление, граница по оси движения, которую нельзя пересечь
        static readonly object[][] Walls =
        {
            new object[] { "closed gate", new Vector3(-3, 0.05f, 4), Vector3.left, -4.95f },
            new object[] { "pen fence", new Vector3(-9, 0.05f, -1), Vector3.forward, 0.93f },
            new object[] { "table", new Vector3(0, 0.1f, 5), Vector3.forward, 6.8f },
            new object[] { "deck post", new Vector3(2, 0.1f, 4.2f), Vector3.forward, 5.42f },
            new object[] { "intake", new Vector3(9, 0.05f, 4), Vector3.forward, 6.75f },
            new object[] { "shop", new Vector3(4, 0.05f, -3), Vector3.right, 7.25f },
            new object[] { "south fence", new Vector3(0, 0.05f, -11), Vector3.back, -12.93f },
            new object[] { "north fence", new Vector3(-3, 0.05f, 15), Vector3.forward, 16.93f },
            new object[] { "west fence", new Vector3(-27, 0.05f, -9), Vector3.left, -28.93f },
            new object[] { "east fence", new Vector3(15, 0.05f, 3), Vector3.right, 16.93f },
        };

        [UnityTest] public IEnumerator Obstacles_StopThePlayer()
        {
            yield return Play();
            foreach (var w in Walls)
            {
                var dirv = (Vector3)w[2];
                var limit = Convert.ToSingle(w[3]);
                player.Teleport((Vector3)w[1], Mathf.Atan2(dirv.x, dirv.z) * Mathf.Rad2Deg, 0);
                yield return Frames(3);
                var start = Vector3.Dot(Pos, dirv);
                input.Press(keyboard.wKey);
                yield return Frames(240);
                input.Release(keyboard.wKey);
                yield return Frames(10);
                var along = Vector3.Dot(Pos, dirv);
                var sign = dirv.x + dirv.z;
                Assert.Less(along, limit * sign, w[0] + ": passed through, at " + Pos);
                Assert.Greater(along, start + 0.3f, w[0] + ": did not move, test is not valid");
            }
            yield return WalkIntoSheep();
            Assert.Greater(minY, -0.05f, "fell through the ground");
        }

        /// <summary>Овцу можно обойти боком, но не пройти насквозь.</summary>
        IEnumerator WalkIntoSheep()
        {
            var herd = UnityEngine.Object.FindFirstObjectByType<Herd>();
            var sheep = herd.Agents.First(a => a.Position.z < 4).Position;
            player.Teleport(new Vector3(sheep.x, 0.05f, 4.2f), 180, 0);
            yield return Frames(3);
            var closest = float.MaxValue;
            input.Press(keyboard.wKey);
            for (var i = 0; i < 120; i++) { yield return Frames(1); closest = Mathf.Min(closest, Flat(Pos, sheep)); }
            input.Release(keyboard.wKey);
            yield return Frames(10);
            Assert.That(closest, Is.InRange(0.5f, 1.1f), "walks up to the sheep but not through it");
        }

        [UnityTest] public IEnumerator Gate_DoesNotCloseOnThePlayer()
        {
            var gate = UnityEngine.Object.FindFirstObjectByType<PenGate>();
            yield return Play();
            yield return WalkTo(-3.4f, 4);
            yield return UseAt(new Vector3(-5, 0.9f, 4), StationIds.Pen, "station.pen_main.opened");
            yield return Frames(40);
            yield return WalkTo(-5, 4.2f);
            Assert.AreEqual("station.pen_main.blocked", gate.Use(player));
            Assert.IsTrue(gate.IsOpen);
            yield return WalkTo(-3.8f, 4.3f);
            yield return UseAt(gate.leaf.bounds.center, StationIds.Pen, "station.pen_main.closed");
            yield return Frames(40);
            Assert.IsFalse(gate.IsOpen);
        }

        [UnityTest] public IEnumerator Start_WaitsForClickAndIgnoresInput()
        {
            var p = Pos;
            Assert.IsTrue(hud.MenuVisible);
            input.Press(keyboard.wKey);
            input.Press(keyboard.eKey);
            input.Set(mouse.delta, new Vector2(200, 0));
            yield return Frames(30);
            Assert.AreEqual(PlayState.Paused, session.State);
            Assert.Less(Vector3.Distance(p, Pos), 0.01f);
            Assert.AreEqual(0, player.Yaw, 0.01f);
            Assert.IsFalse(cursor.IsLocked);
        }

        [UnityTest] public IEnumerator Esc_PausesReleasesAndNeverResumes()
        {
            yield return Play();
            input.Press(keyboard.wKey);
            yield return Frames(20);
            input.Press(keyboard.escapeKey);
            yield return Frames(2);
            yield return AssertPausedAndStill();
            input.Release(keyboard.escapeKey);
            yield return Frames(2);
            foreach (var key in new[] { keyboard.escapeKey, keyboard.enterKey, keyboard.spaceKey })
            {
                input.Press(key); yield return Frames(3); input.Release(key); yield return Frames(3);
                Assert.AreEqual(PlayState.Paused, session.State, key.name + " resumed the game");
            }
            // W «отпущена» вне игры: после возврата игрок стоит
            yield return Play();
            var p = Pos;
            yield return Frames(20);
            Assert.Less(Flat(p, Pos), 0.01f, "W is stuck after resume");
        }

        [UnityTest] public IEnumerator FocusLoss_PausesAndKeysDoNotStick()
        {
            yield return Play();
            input.Press(keyboard.wKey);
            yield return Frames(20);
            session.SendMessage("OnApplicationFocus", false);
            yield return AssertPausedAndStill();
            session.SendMessage("OnApplicationFocus", true);
            yield return Frames(5);
            Assert.AreEqual(PlayState.Paused, session.State, "focus must not resume the game");
            yield return Play();
            var p = Pos;
            yield return Frames(20);
            Assert.Less(Flat(p, Pos), 0.01f, "W is stuck after focus loss");
        }

        [UnityTest] public IEnumerator CursorLostOutsideGame_Pauses()
        {
            yield return Play();
            cursor.IsLocked = false; // так Web сообщает об Esc
            yield return Frames(2);
            yield return AssertPausedAndStill();
        }

        [UnityTest] public IEnumerator CursorDenied_ReturnsToMenuWithHint()
        {
            cursor.Deny = true;
            hud.PlayButton.onClick.Invoke();
            for (var t = Time.realtimeSinceStartup; Time.realtimeSinceStartup - t < 2f;) yield return Frames(1);
            Assert.AreEqual(PlayState.Paused, session.State);
            Assert.IsTrue(session.LockFailed);
            Assert.IsTrue(hud.MenuVisible);
        }

        [UnityTest] public IEnumerator CorruptSave_IsNotTouchedUntilPlayerDecides()
        {
            Directory.CreateDirectory(dir);
            var saves = new SaveService(dir);
            File.WriteAllText(saves.MainPath, "{ broken");
            yield return SceneManager.LoadSceneAsync("Farm");
            root = UnityEngine.Object.FindFirstObjectByType<GameRoot>();
            yield return null;
            Assert.AreEqual("save.Corrupt", root.SaveStatusKey);
            root.Bus.Publish(new StationUsed(StationIds.Table, "station.table_manual_1.used"));
            Assert.AreEqual("{ broken", File.ReadAllText(saves.MainPath));
            root.SetAsideAndSave();
            Assert.AreEqual("save.Ok", root.SaveStatusKey);
            Assert.AreEqual("{ broken", File.ReadAllText(saves.MainPath + ".aside-1"));
            Assert.AreEqual(SaveState.Ok, saves.Load().State);
        }

        static float Flat(Vector3 a, Vector3 b) => new Vector2(a.x - b.x, a.z - b.z).magnitude;

        IEnumerator AssertPausedAndStill()
        {
            Assert.AreEqual(PlayState.Paused, session.State);
            Assert.IsFalse(cursor.IsLocked);
            Assert.IsTrue(hud.MenuVisible);
            var p = Pos;
            var yaw = player.Yaw;
            var used = root.Data.StationsUsed.Count;
            input.Set(mouse.delta, new Vector2(300, 0));
            yield return Tap();
            yield return Frames(20);
            input.Set(mouse.delta, Vector2.zero);
            Assert.Less(Vector3.Distance(p, Pos), 0.001f, "moved while paused");
            Assert.AreEqual(yaw, player.Yaw, 0.001f, "looked while paused");
            Assert.AreEqual(used, root.Data.StationsUsed.Count, "used a station while paused");
        }
    }
}
