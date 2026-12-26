using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using Strigal.UI;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEngine.UI;

namespace Strigal.Tests.PlayMode
{
    /// <summary>M13: меню, настройки, статистика, подсказки. Ни одна строка не обрезана ни на одном языке.</summary>
    public class UiTests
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
        Hud hud;
        StoryScreen story;
        SettingsScreen settings;
        StatsScreen stats;
        ShopScreen shop;
        FarmBot bot;
        string dir;
        (float master, float effects, float music, int quality, int size, bool hints) before;

        [UnitySetUp] public IEnumerator SetUp()
        {
            input.Setup();
            dir = Path.Combine(Path.GetTempPath(), "strigal-ui-" + Guid.NewGuid().ToString("N"));
            GameRoot.SaveDirectoryOverride = dir;
            Time.captureDeltaTime = 1f / 60f;
            yield break;
        }

        [UnityTearDown] public IEnumerator TearDown()
        {
            Time.captureDeltaTime = 0;
            if (root != null && root.Text.Language != "ru") root.ToggleLanguage();
            GameSettings.SetMaster(before.master); GameSettings.SetEffects(before.effects); GameSettings.SetMusic(before.music); GameSettings.SetQuality(before.quality); GameSettings.SetHud(before.size); GameSettings.SetHints(before.hints);
            bot?.Dispose();
            yield return SceneManager.LoadSceneAsync("Farm");
            GameRoot.SaveDirectoryOverride = null;
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            input.TearDown();
        }

        IEnumerator Load(SaveData save = null)
        {
            if (save != null) new SaveService(dir).Save(save);
            yield return SceneManager.LoadSceneAsync("Farm");
            Find();
            before = (GameSettings.Master, GameSettings.Effects, GameSettings.Music, GameSettings.Quality, GameSettings.Hud, GameSettings.Hints);
            yield return null;
        }

        void Find()
        {
            T One<T>() where T : UnityEngine.Object => UnityEngine.Object.FindFirstObjectByType<T>();
            root = One<GameRoot>(); session = One<PlaySession>(); hud = One<Hud>(); story = One<StoryScreen>(); settings = One<SettingsScreen>(); stats = One<StatsScreen>(); shop = One<ShopScreen>();
            session.CursorLock = new FakeCursor();
            bot = new FarmBot(root, session, One<PlayerController>(), One<Interactor>(), One<Strigal.World.Herd>(), One<Strigal.World.ShearController>(), shop);
        }

        IEnumerator Play()
        {
            session.RequestPlay();
            for (var i = 0; i < 5; i++) yield return null;
            Assert.AreEqual(PlayState.Playing, session.State);
        }

        static SaveData Rich()
        {
            var d = new SaveData { PlansCompleted = 6, MilestonesGiven = 7, CreditedGrams = 100_000_000_000, FactGrams = 5_000_000_000, Coins = 123_456_789 };
            foreach (var id in ToolIds.All) d.Tools.Add(id);
            foreach (var x in GameRoot.LookUpgrades(5)) d.Upgrades[x.Key] = x.Value;
            return d;
        }

        /// <summary>Видимые надписи, которым не хватает места: такие строки игрок увидит обрезанными.</summary>
        List<string> Cut()
        {
            Canvas.ForceUpdateCanvases();
            var bad = new List<string>();
            foreach (var t in hud.GetComponentsInChildren<Text>())
            {
                if (t.text == "" || t.GetComponentInParent<RectMask2D>() != null) continue;
                var r = t.rectTransform.rect;
                if (t.resizeTextForBestFit)
                {
                    var s = t.GetGenerationSettings(r.size);
                    s.fontSize = t.resizeTextMinSize; s.resizeTextForBestFit = false; s.scaleFactor = 1;
                    if (new TextGenerator().GetPreferredHeight(t.text, s) > r.height + 1) bad.Add(root.Text.Language + ": " + t.text);
                }
                else if (t.preferredHeight > r.height + 1 || !t.text.Contains(" ") && t.preferredWidth > r.width + 1) bad.Add(root.Text.Language + " " + t.transform.parent.name + " " + t.preferredHeight + ">" + r.height + ": " + t.text);
            }
            return bad;
        }

        IEnumerator BothLanguages(Func<IEnumerator> show)
        {
            var bad = new List<string>();
            for (var i = 0; i < 2; i++)
            {
                root.ToggleLanguage();
                yield return show();
                yield return null;
                bad.AddRange(Cut());
            }
            Assert.IsEmpty(bad, string.Join("\n", bad));
        }

        [UnityTest] public IEnumerator Menu_ShowsRightItems()
        {
            yield return Load();
            bool Shown(string key) => hud.MenuItem(key).gameObject.activeSelf;
            Assert.IsFalse(Shown("menu.new_game"), "nothing to start over");
            Assert.IsTrue(Shown("menu.settings") && Shown("menu.gallery") && Shown("menu.credits"));
            Assert.IsFalse(Shown("menu.save"));
            yield return Play();
            session.Pause();
            yield return null;
            Assert.IsTrue(Shown("menu.save") && Shown("menu.main") && Shown("menu.settings"));
            Assert.IsFalse(Shown("menu.gallery") || Shown("menu.new_game"));
            yield return bot.Click(hud.MenuItem("menu.settings"));
            Assert.IsTrue(settings.Visible && !hud.MenuVisible);
            yield return bot.Press(Key.Escape);
            Assert.IsTrue(!settings.Visible && hud.MenuVisible);
            // игра с прогрессом: новая ферма только со второго нажатия
            root.Data.FactGrams = 5000;
            yield return bot.Click(hud.MenuItem("menu.main"));
            bot.Dispose();
            for (var i = 0; i < 5; i++) yield return null;
            Find();
            yield return null;
            Assert.IsTrue(Shown("menu.new_game") && !session.Started);
            yield return bot.Click(hud.MenuItem("menu.new_game"));
            Assert.AreEqual(5000, root.Data.FactGrams, "the first click only asks");
            Assert.AreEqual(root.Text["menu.new_game_sure"], hud.MenuItem("menu.new_game").GetComponentInChildren<Text>().text);
            yield return bot.Click(hud.MenuItem("menu.new_game"));
            bot.Dispose();
            for (var i = 0; i < 5; i++) yield return null;
            Find();
            Assert.AreEqual(0, root.Data.FactGrams);
        }

        [UnityTest] public IEnumerator Settings_ApplyAndSurviveNewGame()
        {
            yield return Load();
            GameSettings.SetMaster(0.5f); GameSettings.SetEffects(0.25f); GameSettings.SetMusic(0); GameSettings.SetHud(120); GameSettings.SetHints(false); GameSettings.SetQuality(0);
            Assert.AreEqual(0.5f, AudioListener.volume, 0.001f);
            root.NewGame();
            bot.Dispose();
            for (var i = 0; i < 5; i++) yield return null;
            Find();
            Assert.AreEqual((0.5f, 0.25f, 0f, 120, false, 0), (GameSettings.Master, GameSettings.Effects, GameSettings.Music, GameSettings.Hud, GameSettings.Hints, GameSettings.Quality));
            yield return Play();
            yield return null;
            Assert.AreEqual("", hud.HintText);
            GameSettings.SetHints(true);
            yield return null;
            Assert.AreEqual(root.Text["hint.pen"], hud.HintText);
        }

        [UnityTest] public IEnumerator Hud_PanelsDoNotOverlapAtAnySize([Values(80, 100, 120)] int size)
        {
            yield return Load(Rich());
            GameSettings.SetHud(size);
            yield return Play();
            root.Farm.TryTake(root.Data.Sheep[0]); root.Farm.TryLead(root.Data.Sheep[0]); root.Farm.TryPlace();
            root.Bus.Publish(new Notice("milestone.door"));
            for (var i = 0; i < 5; i++) yield return null;
            Canvas.ForceUpdateCanvases();
            var names = new[] { "Coins", "Mail", "Plan", "Bag", "Herd", "Crew", "Shorn", "Toast", "Hint", "Slot1", "Slot2", "Slot3", "Slot4", "Slot5", "Slot6" };
            var boxes = hud.GetComponentsInChildren<Image>().Where(i => names.Contains(i.name)).Select(i => { var c = new Vector3[4]; i.rectTransform.GetWorldCorners(c); return (i.name, rect: Rect.MinMaxRect(c[0].x, c[0].y, c[2].x, c[2].y)); }).ToArray();
            Assert.GreaterOrEqual(boxes.Length, 12);
            for (var i = 0; i < boxes.Length; i++)
            {
                Assert.IsTrue(boxes[i].rect.xMin >= -1 && boxes[i].rect.yMin >= -1 && boxes[i].rect.xMax <= Screen.width + 1 && boxes[i].rect.yMax <= Screen.height + 1, boxes[i].name + " is off the screen");
                for (var j = 0; j < i; j++) Assert.IsFalse(boxes[i].rect.Overlaps(boxes[j].rect), boxes[i].name + " covers " + boxes[j].name);
            }
            yield return BothLanguages(() => null);
        }

        [UnityTest] public IEnumerator Stats_ShowRealNumbers()
        {
            yield return Load();
            yield return Play();
            yield return bot.Press(Key.Tab);
            Assert.IsTrue(stats.Visible);
            StringAssert.Contains(root.Text["stats.measuring"], stats.Values);
            StringAssert.Contains(root.Text["stats.forecast_measuring"], stats.Note);
            root.Farm.Tick(60_000);
            yield return null;
            StringAssert.Contains(root.Text["stats.forecast_none"], stats.Note, "no deliveries, no promise");
            root.Data.BagGrams = 5000;
            var coins = root.Farm.Deliver().Coins;
            yield return null;
            Assert.Greater(coins, 0);
            Assert.IsNotNull(root.Farm.MinutesToPlan);
            StringAssert.DoesNotContain(root.Text["stats.forecast_none"], stats.Note);
            StringAssert.Contains(root.Text.Format("stats.coins_min", root.Farm.Flow.CoinsPerMinute), stats.Values);
            yield return bot.Press(Key.Tab);
            yield return bot.Frames(5);
            Assert.AreEqual((false, PlayState.Playing), (stats.Visible, session.State));
        }

        [UnityTest, Timeout(300000)] public IEnumerator NoTextIsCut()
        {
            yield return Load(Rich());
            yield return BothLanguages(() => null);
            settings.Open(); yield return BothLanguages(() => { settings.Open(); return null; }); settings.Close();
            foreach (var e in EndingIds.All) root.Meta.Endings.Add(e);
            yield return BothLanguages(() => { story.OpenGallery(); return null; });
            foreach (var e in EndingIds.All)
            {
                story.Play(e, true);
                for (var i = 0; i < 3; i++) { yield return null; var bad = Cut(); Assert.IsEmpty(bad, string.Join("\n", bad)); story.Next(); }
            }
            yield return Load(Rich());
            yield return Play();
            session.OpenScreen("shop");
            foreach (var n in root.Farm.Balance.Catalog.Nodes) yield return BothLanguages(() => bot.Click(shop.CardOf(n.Id)));
            session.CloseScreen(); for (var i = 0; i < 3; i++) yield return null;
            session.OpenScreen(StatsScreen.ScreenId); yield return BothLanguages(() => null);
            session.CloseScreen(); for (var i = 0; i < 3; i++) yield return null;
            session.OpenScreen(StoryScreen.MailScreen);
            foreach (var l in root.Farm.Mail.ToList()) yield return BothLanguages(() => { story.Open(l.Id); return null; });
            session.CloseScreen(); for (var i = 0; i < 3; i++) yield return null;
            foreach (var step in new[] { "", RoomSteps.Original, RoomSteps.Units })
            {
                if (step != "") root.Data.Room.Add(step);
                foreach (var id in new[] { RoomIds.Terminal, RoomIds.Desk, RoomIds.Machine, RoomIds.Switch })
                {
                    yield return BothLanguages(() => { root.Bus.Publish(new DocumentOpened(id)); return null; });
                    session.CloseScreen(); for (var i = 0; i < 3; i++) yield return null;
                }
            }
        }
    }
}
