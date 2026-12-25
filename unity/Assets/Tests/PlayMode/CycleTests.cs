using System;
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using Strigal.UI;
using Strigal.World;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace Strigal.Tests.PlayMode
{
    /// <summary>Ручной цикл M2 в настоящей сцене: бот с виртуальными мышью и клавиатурой.</summary>
    public class CycleTests
    {
        sealed class FakeCursor : ICursorLock
        {
            public bool IsLocked { get; set; }
            public void Request() => IsLocked = true;
            public void Release() => IsLocked = false;
        }

        readonly InputTestFixture input = new InputTestFixture();
        GameRoot root;
        PlaySession session;
        PlayerController player;
        Herd herd;
        ShearController shear;
        Hud hud;
        FarmBot bot;
        string dir;

        [UnitySetUp] public IEnumerator SetUp()
        {
            input.Setup();
            dir = Path.Combine(Path.GetTempPath(), "strigal-cycle-" + Guid.NewGuid().ToString("N"));
            GameRoot.SaveDirectoryOverride = dir;
            Time.captureDeltaTime = 1f / 60f;
            yield return Load();
        }

        [UnityTearDown] public IEnumerator TearDown()
        {
            Time.captureDeltaTime = 0;
            bot.Dispose();
            yield return SceneManager.LoadSceneAsync("Farm");
            GameRoot.SaveDirectoryOverride = null;
            GameRoot.ToolTestOverride = null;
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            input.TearDown();
        }

        IEnumerator Load()
        {
            bot?.Dispose();
            yield return SceneManager.LoadSceneAsync("Farm");
            T Find<T>() where T : UnityEngine.Object => UnityEngine.Object.FindFirstObjectByType<T>();
            root = Find<GameRoot>(); session = Find<PlaySession>(); player = Find<PlayerController>(); herd = Find<Herd>(); shear = Find<ShearController>(); hud = Find<Hud>();
            session.CursorLock = new FakeCursor();
            bot = new FarmBot(root, session, player, Find<Interactor>(), herd, shear) { OnFrame = NotInsideAnything };
            yield return null;
        }

        void NotInsideAnything()
        {
            var p = player.transform.position;
            foreach (var h in Physics.OverlapCapsule(p + Vector3.up * 0.4f, p + Vector3.up * 1.5f, player.Body.radius - 0.06f, ~0, QueryTriggerInteraction.Ignore))
                if (h != player.Body) Assert.Fail("inside " + h.name + " at " + p);
        }

        IEnumerator Play() { hud.PlayButton.onClick.Invoke(); yield return bot.Frames(5); Assert.AreEqual(PlayState.Playing, session.State); }

        IEnumerator Do(IEnumerator action) { yield return action; Assert.IsNull(bot.Error); }

        [UnityTest, Timeout(900000)] public IEnumerator FullCycle_ThreeSheepDeliveryPurchaseAndFaster()
        {
            yield return Play();
            yield return Do(bot.FullCycle());
            foreach (var l in bot.Log) Debug.Log("BOT_TIME " + l);
            root.Save();
            var saved = new SaveService(dir).Load().Data;
            Assert.AreEqual(SaveCodec.Encode(root.Data), SaveCodec.Encode(saved));
        }

        [UnityTest, Timeout(600000)] public IEnumerator SheepReturnsByItselfAndRegrows()
        {
            yield return Play();
            yield return Do(bot.Fetch());
            var sheep = root.Farm.OnTable;
            var actor = herd.Of(sheep);
            yield return Do(bot.Shear());
            Assert.AreEqual(SheepState.Returning, sheep.State);
            var t = bot.Clock;
            while (sheep.State == SheepState.Returning && bot.Clock - t < 20) yield return bot.Frame();
            Assert.AreEqual(SheepState.Growing, sheep.State);
            Assert.IsTrue(herd.InPen(actor.transform.position), "sheep stands at " + actor.transform.position);
            t = bot.Clock;
            while (sheep.State == SheepState.Growing && bot.Clock - t < 80) yield return bot.Frame();
            Assert.AreEqual(75f, bot.Clock - t, 0.5f);
            Assert.AreEqual(SheepState.ReadyNormal, sheep.State);
        }

        [UnityTest, Timeout(600000)] public IEnumerator ReleaseReturnsTheSheepWithItsWool()
        {
            yield return Play();
            yield return Do(bot.WalkTo(-3.4f, 4));
            yield return Do(bot.Use(new Vector3(-5, 0.9f, 4), StationIds.Pen));
            yield return bot.Frames(30);
            yield return Do(bot.WalkTo(-8.3f, 4));
            var actor = herd.actors[3];
            yield return Do(bot.Use(actor.transform.position + Vector3.up * 0.7f, actor.stationId));
            Assert.AreEqual(root.Text["sheep.taken"], hud.ToastText);
            yield return Do(bot.Use(herd.actors[4].transform.position + Vector3.up * 0.7f, herd.actors[4].stationId));
            Assert.AreEqual(root.Text["sheep.already"], hud.ToastText);
            Assert.AreEqual(SheepState.ReadyNormal, herd.actors[4].Record.State);
            yield return Do(bot.WalkTo(-3.4f, 4));
            yield return Do(bot.WalkTo(2, 0));
            Assert.AreEqual(SheepState.InTransit, actor.Record.State);
            Assert.IsFalse(herd.InPen(actor.transform.position));
            yield return bot.Press(Key.Q);
            Assert.AreEqual(SheepState.Returning, actor.Record.State);
            for (var t = bot.Clock; actor.IsWalking && bot.Clock - t < 20;) yield return bot.Frame();
            Assert.AreEqual(SheepState.ReadyNormal, actor.Record.State);
            Assert.AreEqual(0, Farm.ShornPermille(actor.Record));
            Assert.IsTrue(herd.InPen(actor.transform.position));
            Assert.AreEqual(0, root.Data.BagGrams);
        }

        [UnityTest, Timeout(600000)] public IEnumerator PauseAndFocusLossStopTheCut_ReloadKeepsIt()
        {
            yield return Play();
            yield return Do(bot.Fetch());
            // середина стрижки с зажатой кнопкой
            var run = bot.Shear(() => { if (Farm.ShornPermille(root.Farm.OnTable) < 400) return false; if (session.State == PlayState.Playing) session.SendMessage("OnApplicationFocus", false); return true; });
            yield return run;
            Assert.AreEqual(PlayState.Paused, session.State);
            var wool = root.Farm.OnTable.Wool.ToArray();
            var bag = root.Data.BagGrams;
            Assert.Greater(bag, 700);
            yield return bot.Frames(60);
            CollectionAssert.AreEqual(wool, root.Farm.OnTable.Wool, "cut while paused");
            Assert.IsFalse(shear.Cutting);

            yield return Load();
            Assert.AreEqual(3, SaveData.CurrentSchema);
            CollectionAssert.AreEqual(wool, root.Farm.OnTable.Wool, "wool after reload");
            Assert.AreEqual(bag, root.Data.BagGrams);
            yield return Play();
            Assert.IsTrue(herd.Of(root.Farm.OnTable).transform.position.y > 0.5f, "sheep is not on the table after reload");
            yield return Do(bot.WalkTo(0, 5.85f));
            yield return Do(bot.LookAt(new Vector3(0, 1.2f, 7.1f)));
            yield return Do(bot.Shear());
            Assert.AreEqual(2000, root.Data.BagGrams);
        }

        [UnityTest] public IEnumerator NoShearingInThePen()
        {
            yield return Play();
            player.Teleport(new Vector3(-8.4f, 0.05f, 4), 180, 25);
            yield return bot.Frames(5);
            var mouse = Mouse.current;
            input.Press(mouse.leftButton);
            yield return null;
            yield return null;
            Assert.AreEqual(root.Text["shear.only_table"], hud.ToastText);
            for (var i = 0; i < 60; i++) yield return null;
            input.Release(mouse.leftButton);
            Assert.IsTrue(root.Data.Sheep.All(s => Farm.ShornPermille(s) == 0));
            Assert.AreEqual(0, root.Data.BagGrams);
        }

        [UnityTest] public IEnumerator OldSaveM1_OpensWithAHerd()
        {
            Directory.CreateDirectory(dir);
            File.Copy("Assets/Tests/EditMode/Fixtures/save_v1.json", new SaveService(dir).MainPath, true);
            yield return Load();
            Assert.AreEqual("save.Ok", root.SaveStatusKey);
            Assert.AreEqual(100_000_000_000, root.Data.FactGrams);
            Assert.AreEqual(5, root.Farm.Count(SheepState.ReadyNormal));
            Assert.AreEqual(5, herd.actors.Length);
        }

        IEnumerator ToolTest()
        {
            GameRoot.ToolTestOverride = true;
            yield return Load();
            yield return Play();
        }

        [UnityTest, Timeout(900000)] public IEnumerator Calibration_EveryToolIsInItsRange()
        {
            yield return ToolTest();
            var plain = new float[6];
            var best = new float[6];
            yield return Do(bot.Calibrate(false, (i, s) => plain[i] = s));
            yield return Do(bot.Calibrate(true, (i, s) => best[i] = s));
            foreach (var line in bot.Log) Debug.Log("BOT_TIME " + line);
            for (var i = 0; i < 6; i++)
            {
                var tool = root.Farm.Balance.Tools[i];
                Assert.That(plain[i], Is.InRange((float)tool.TargetSecondsMin, (float)tool.TargetSecondsMax), tool.Id);
                Assert.Less(best[i], plain[i], tool.Id + " with upgrades");
            }
        }

        [UnityTest, Timeout(600000)] public IEnumerator SwitchingMidCut_StopsUntilNextPressAndKeepsProgress()
        {
            yield return ToolTest();
            player.Teleport(new Vector3(0, 0.1f, 5.85f), 0, 20);
            yield return Do(bot.PutSheepOnTable());
            yield return Do(bot.SelectTool(2));
            yield return Do(bot.LookAt(new Vector3(0, 1.25f, 7.1f)));
            bot.HoldShear(true);
            yield return bot.Frames(40);
            Assert.IsTrue(shear.Cutting);
            Assert.IsTrue(shear.MotorRunning);
            yield return Do(bot.SelectTool(3));
            var wool = root.Farm.OnTable.Wool.ToArray();
            var bag = root.Data.BagGrams;
            Assert.Greater(bag, 0);
            Assert.AreEqual(ToolIds.Pro, shear.Tool.toolId);
            yield return bot.Frames(30); // ЛКМ всё ещё зажата
            Assert.IsFalse(shear.Cutting);
            Assert.IsFalse(shear.MotorRunning);
            CollectionAssert.AreEqual(wool, root.Farm.OnTable.Wool);
            Assert.AreEqual(bag, root.Data.BagGrams);
            bot.HoldShear(false);
            yield return bot.Frames(3);
            bot.HoldShear(true);
            yield return bot.Frames(30);
            Assert.IsTrue(shear.Cutting);
            Assert.Greater(root.Data.BagGrams, bag);
            session.SendMessage("OnApplicationFocus", false);
            yield return bot.Frames(3);
            Assert.IsFalse(shear.MotorRunning, "motor runs without focus");
            Assert.IsFalse(shear.GetComponents<AudioSource>().Any(a => a.loop && a.isPlaying), "motor is heard on pause");
            bot.HoldShear(false);
        }

        [UnityTest, Timeout(600000)] public IEnumerator Shop_SellsToolToBot_HotbarAndReloadKeepIt()
        {
            root.Data.Coins = root.Farm.Balance.Tools[1].CostCoins + root.Farm.Balance.WidthLevels[0].CostCoins + root.Farm.Balance.SpeedLevels[0].CostCoins;
            yield return Play();
            yield return Do(bot.Press(Key.Digit2));
            Assert.AreEqual(ToolIds.Shears, root.Data.SelectedTool, "not bought yet");
            yield return Do(bot.BuyLine(ShopLine.Tool));
            yield return Do(bot.BuyLine(ShopLine.Width));
            yield return Do(bot.BuyLine(ShopLine.Speed));
            Assert.AreEqual(0, root.Data.Coins);
            yield return Do(bot.Press(Key.E));
            Assert.AreEqual((1L, 1L, 2), (root.Data.SpeedLevel, root.Data.WidthLevel, root.Data.Tools.Count), "bought without coins");
            yield return Do(bot.SelectTool(1));
            root.Save();
            yield return Load();
            Assert.AreEqual(ToolIds.Mechanical, root.Data.SelectedTool);
            Assert.AreEqual(ToolIds.Mechanical, shear.Tool.toolId);
            Assert.AreEqual((1L, 1L, 2), (root.Data.SpeedLevel, root.Data.WidthLevel, root.Data.Tools.Count));
        }

        [UnityTest] public IEnumerator ToolTest_LeavesPlayerSaveAlone()
        {
            root.Data.Coins = 77;
            root.Save();
            string Files() => string.Join("|", Directory.GetFiles(dir).OrderBy(f => f).Select(f => Path.GetFileName(f) + File.ReadAllText(f)));
            var before = Files();
            yield return ToolTest();
            Assert.AreEqual(6, root.Data.Tools.Count);
            root.Save();
            root.SetAsideAndSave();
            yield return bot.Frames(200);
            Assert.AreEqual(before, Files());
            GameRoot.ToolTestOverride = false;
            yield return Load();
            Assert.AreEqual(77, root.Data.Coins);
            Assert.AreEqual(1, root.Data.Tools.Count);
        }
    }
}
