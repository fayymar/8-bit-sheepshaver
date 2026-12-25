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
        ShopScreen shop;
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
            GameRoot.HerdTestOverride = null;
            GameRoot.GoldTestOverride = null;
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            input.TearDown();
        }

        IEnumerator Load()
        {
            bot?.Dispose();
            yield return SceneManager.LoadSceneAsync("Farm");
            T Find<T>() where T : UnityEngine.Object => UnityEngine.Object.FindFirstObjectByType<T>();
            root = Find<GameRoot>(); session = Find<PlaySession>(); player = Find<PlayerController>(); herd = Find<Herd>(); shear = Find<ShearController>(); hud = Find<Hud>(); shop = Find<ShopScreen>();
            session.CursorLock = new FakeCursor();
            bot = new FarmBot(root, session, player, Find<Interactor>(), herd, shear, shop) { OnFrame = NotInsideAnything };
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
            Assert.IsTrue(herd.InPen(actor.Position), "sheep stands at " + actor.Position);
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
            var actor = herd.Agents[3];
            yield return Do(bot.Use(actor.Position + Vector3.up * 0.7f, actor.Record.Id));
            Assert.AreEqual(root.Text["sheep.taken"], hud.ToastText);
            yield return Do(bot.Use(herd.Agents[4].Position + Vector3.up * 0.7f, herd.Agents[4].Record.Id));
            Assert.AreEqual(root.Text["sheep.already"], hud.ToastText);
            Assert.AreEqual(SheepState.ReadyNormal, herd.Agents[4].Record.State);
            yield return Do(bot.WalkTo(-3.4f, 4));
            yield return Do(bot.WalkTo(2, 0));
            Assert.AreEqual(SheepState.InTransit, actor.Record.State);
            Assert.IsFalse(herd.InPen(actor.Position));
            yield return bot.Press(Key.Q);
            Assert.AreEqual(SheepState.Returning, actor.Record.State);
            for (var t = bot.Clock; actor.IsWalking && bot.Clock - t < 20;) yield return bot.Frame();
            Assert.AreEqual(SheepState.ReadyNormal, actor.Record.State);
            Assert.AreEqual(0, Farm.ShornPermille(actor.Record));
            Assert.IsTrue(herd.InPen(actor.Position));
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
            Assert.AreEqual(5, SaveData.CurrentSchema);
            CollectionAssert.AreEqual(wool, root.Farm.OnTable.Wool, "wool after reload");
            Assert.AreEqual(bag, root.Data.BagGrams);
            yield return Play();
            Assert.IsTrue(herd.Of(root.Farm.OnTable).Position.y > 0.5f, "sheep is not on the table after reload");
            yield return Do(bot.WalkTo(0, 5.85f));
            yield return Do(bot.LookAt(new Vector3(0, 1.2f, 7.1f)));
            yield return Do(bot.Shear());
            Assert.AreEqual(2000, root.Data.BagGrams);
        }

        [UnityTest] public IEnumerator NoShearingInThePen()
        {
            yield return Play();
            var near = herd.Agents.First(a => a.Position.z < 4).Position;
            player.Teleport(new Vector3(near.x, 0.05f, 4), 180, 25);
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
            Assert.AreEqual(5, herd.Agents.Count);
        }

        [UnityTest, Timeout(900000)] public IEnumerator Gold_DogBringsPlayerShearsTenfold()
        {
            GameRoot.GoldTestOverride = true;
            yield return Load();
            yield return Play();
            yield return Do(bot.GoldCycle());
            foreach (var l in bot.Log) Debug.Log("BOT_TIME " + l);
            StringAssert.Contains("Бобик", hud.ToastText);
        }

        /// <summary>Без собаки: игрок сам ведёт золотую; обычный стол её не берёт, а обычную овцу не берёт золотой.</summary>
        [UnityTest, Timeout(600000)] public IEnumerator Gold_PlayerWithoutDogUsesTheSeparateTable()
        {
            GameRoot.GoldTestOverride = true;
            yield return Load();
            foreach (var id in new[] { UpgradeIds.Dog, UpgradeIds.DogTraining, UpgradeIds.DogDelivery }) root.Data.Upgrades.Remove(id);
            yield return Play();
            foreach (var s in root.Data.Sheep.Where(s => !s.Golden)) { s.State = SheepState.Growing; s.RegrowMsLeft = 60_000; Array.Clear(s.Wool, 0, s.Wool.Length); }
            yield return bot.Fetch();
            StringAssert.StartsWith("sheep is not on the table", bot.Error, "the regular table must refuse gold");
            Assert.AreEqual(root.Text["gold.other_table"], hud.ToastText);
            Assert.IsTrue(root.Farm.Led.Golden);
            bot.Dispose();
            bot = new FarmBot(root, session, player, UnityEngine.Object.FindFirstObjectByType<Interactor>(), herd, shear, shop) { OnFrame = NotInsideAnything };
            yield return Do(bot.WalkTo(0, 3.8f));
            yield return Do(bot.WalkTo(-1.5f, -2.6f));
            yield return Do(bot.WalkTo(-2.9f, -4.15f));
            yield return bot.Frames(60);
            yield return Do(bot.Use(herd.goldTable.transform.position + Vector3.up * 0.8f, StationIds.GoldTable));
            Assert.AreEqual(root.Data.Sheep.First(s => s.Owner == StationIds.GoldTable), root.Farm.On(StationIds.GoldTable));
            yield return bot.Frames(30);
            var bag = root.Data.BagGrams;
            yield return Do(bot.Shear(() => root.Data.BagGrams > bag + 2500));
            Assert.Greater(root.Data.BagGrams, bag + 2500, "more than a whole regular sheep");
        }

        /// <summary>Полное стадо: подробных овец не больше предела, до овцы в глубине можно дойти, забрать её и вернуть на место.</summary>
        [UnityTest, Timeout(600000)] public IEnumerator Herd250_NearPoolAisleAndReturn()
        {
            GameRoot.HerdTestOverride = 250;
            yield return Load();
            yield return Play();
            Assert.AreEqual(250, herd.Agents.Count);
            yield return Do(bot.WalkTo(-3.4f, 4));
            yield return Do(bot.Use(new Vector3(-5, 0.9f, 4), StationIds.Pen));
            yield return bot.Frames(30);
            yield return Do(bot.WalkTo(-22, 4));
            yield return bot.Frames(30);
            Assert.AreEqual(Herd.MaxNear, herd.NearCount);
            foreach (var near in herd.Agents.OrderBy(x => (x.Position - player.transform.position).sqrMagnitude).Take(8)) Assert.IsNotNull(herd.ViewOf(near), "the closest sheep are detailed");
            Assert.AreEqual(250 - Herd.MaxNear, herd.far.Drawn);
            Assert.AreEqual(Herd.MaxNear, UnityEngine.Object.FindObjectsByType<SheepActor>(FindObjectsSortMode.None).Length);
            var a = herd.Agents.Where(x => x.Record.State == SheepState.ReadyNormal).OrderBy(x => (x.Position - player.transform.position).sqrMagnitude).First();
            var home = a.Position;
            yield return Do(bot.Use(a.Position + Vector3.up * 0.7f, a.Record.Id));
            Assert.AreEqual(a.Record, root.Farm.Led);
            yield return Do(bot.WalkTo(-10, 4));
            Assert.IsNotNull(herd.ViewOf(a), "the led sheep is always detailed");
            yield return bot.Press(Key.Q);
            for (var t = bot.Clock; a.IsWalking && bot.Clock - t < 20;) yield return bot.Frame();
            Assert.AreEqual(home, a.Position);
            Assert.AreEqual(250, herd.Agents.Select(x => x.Position).Distinct().Count());
        }

        /// <summary>Купленные в магазине овцы и загон появляются сразу и остаются после перезагрузки.</summary>
        [UnityTest, Timeout(600000)] public IEnumerator BoughtSheepAndPen_AppearAndSurviveReload()
        {
            yield return Play();
            root.Data.Coins = 1000;
            for (var i = 0; i < 5; i++) yield return Do(bot.Buy(UpgradeIds.Sheep));
            Assert.AreEqual(10, herd.Agents.Count);
            yield return Do(bot.Buy(UpgradeIds.Sheep, expectRefusal: true));
            yield return Do(bot.Buy(UpgradeIds.Pen));
            yield return Do(bot.Buy(UpgradeIds.Sheep));
            Assert.IsTrue(herd.pens[1].activeSelf && !herd.pens[0].activeSelf);
            var coins = root.Data.Coins;
            yield return Load();
            Assert.AreEqual((11, 11, coins), (herd.Agents.Count, root.Data.Sheep.Count, root.Data.Coins));
            Assert.IsTrue(herd.pens[1].activeSelf && !herd.pens[0].activeSelf);
            yield return Play();
            yield return Do(bot.Fetch());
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
            yield return Do(bot.Buy(ToolIds.Mechanical));
            yield return Do(bot.Buy(UpgradeIds.ShearWidth));
            yield return Do(bot.Buy(UpgradeIds.ShearSpeed));
            Assert.AreEqual(0, root.Data.Coins);
            yield return Do(bot.Buy(UpgradeIds.ShearSpeed, expectRefusal: true));
            Assert.AreEqual((1L, 1L, 2), (root.Data.SpeedLevel, root.Data.WidthLevel, root.Data.Tools.Count), "bought without coins");
            yield return Do(bot.SelectTool(1));
            root.Save();
            yield return Load();
            Assert.AreEqual(ToolIds.Mechanical, root.Data.SelectedTool);
            Assert.AreEqual(ToolIds.Mechanical, shear.Tool.toolId);
            Assert.AreEqual((1L, 1L, 2), (root.Data.SpeedLevel, root.Data.WidthLevel, root.Data.Tools.Count));
        }

        [UnityTest, Timeout(600000)] public IEnumerator ShopScreen_FreesTheCursorStopsTheGameInputAndExplainsRefusals()
        {
            yield return Play();
            yield return Do(bot.OpenShop());
            Assert.IsFalse(session.CursorLock.IsLocked);
            Assert.IsFalse(hud.MenuVisible);
            var at = player.transform.position;
            var yaw = player.Yaw;
            yield return Do(bot.Press(Key.W));
            yield return bot.Frames(20);
            Assert.AreEqual(at, player.transform.position);
            Assert.AreEqual(yaw, player.Yaw);
            // ферма живёт, пока открыт магазин
            root.Farm.State.Sheep[0].State = SheepState.Growing;
            root.Farm.State.Sheep[0].RegrowMsLeft = 5000;
            yield return bot.Frames(30);
            Assert.Less(root.Farm.State.Sheep[0].RegrowMsLeft, 5000);
            root.Farm.State.Sheep[0].Regrow(); // дальше сравнивается весь сейв, а время идёт
            foreach (var (id, coins, plans, words) in new[]
            {
                (ToolIds.Mechanical, 0L, 0L, "Не хватает монет: 90"), (ToolIds.Electric, 5000L, 0L, "Сначала купите: Механическая машинка"),
                (ToolIds.Industrial, 5000L, 0L, "Откроется с планом 3 «Бригадир»"), (UpgradeIds.AutoStations, 5000L, 5L, "ещё не готова"),
            })
            {
                root.Data.Coins = coins;
                root.Data.PlansCompleted = plans;
                yield return Do(bot.Click(shop.CardOf(id)));
                Assert.AreEqual(id, shop.Selected);
                StringAssert.Contains(words, shop.ReasonText);
                var before = SaveCodec.Encode(root.Data);
                yield return Do(bot.Click(shop.BuyButton));
                Assert.AreEqual(before, SaveCodec.Encode(root.Data), "refused purchase changed the farm");
            }
            root.Data.PlansCompleted = 0;
            yield return Do(bot.CloseShop());
            Assert.IsTrue(session.CursorLock.IsLocked);
            yield return Do(bot.WalkTo(4, -3));
            // потеря фокуса при открытом магазине ведёт в обычную паузу
            yield return Do(bot.OpenShop());
            session.SendMessage("OnApplicationFocus", false);
            yield return null;
            Assert.AreEqual((PlayState.Paused, false, true), (session.State, shop.Visible, hud.MenuVisible));
        }

        /// <summary>Все карточки внутри экрана, не перекрываются, и ни одна надпись не обрезана на обоих языках.</summary>
        [UnityTest] public IEnumerator ShopScreen_ShowsEveryUpgradeWithoutCutText()
        {
            yield return Play();
            session.OpenScreen();
            foreach (var language in new[] { "ru", "en" })
            {
                if (root.Text.Language != language) root.ToggleLanguage();
                var rects = new System.Collections.Generic.List<Rect>();
                foreach (var node in root.Farm.Balance.Catalog.Nodes)
                {
                    yield return Do(bot.Click(shop.CardOf(node.Id)));
                    Assert.AreEqual(node.Id, shop.Selected);
                    var corners = new Vector3[4];
                    shop.CardOf(node.Id).GetWorldCorners(corners);
                    var r = Rect.MinMaxRect(corners[0].x, corners[0].y, corners[2].x, corners[2].y);
                    Assert.IsTrue(r.xMin >= 0 && r.yMin >= 0 && r.xMax <= Screen.width && r.yMax <= Screen.height, node.Id + " " + r);
                    Assert.IsFalse(rects.Any(x => x.Overlaps(r)), node.Id + " overlaps");
                    rects.Add(r);
                    foreach (var text in shop.GetComponentsInChildren<UnityEngine.UI.Text>().Where(t => t.canvas.name == "ShopCanvas"))
                    {
                        StringAssert.DoesNotContain("[", text.text);
                        Assert.LessOrEqual(text.preferredHeight, text.rectTransform.rect.height + 1, language + " " + node.Id + ": " + text.text);
                        // слово шире поля переносилось бы посередине
                        foreach (var word in text.text.Split(new[] { ' ', '\n' }))
                            Assert.LessOrEqual(text.cachedTextGeneratorForLayout.GetPreferredWidth(word, text.GetGenerationSettings(Vector2.zero)) / text.pixelsPerUnit, text.rectTransform.rect.width + 0.5f, language + ": " + word);
                    }
                }
            }
            root.ToggleLanguage();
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
