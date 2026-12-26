using System;
using System.Collections;
using System.IO;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using Strigal.World;
using UnityEngine;
using UnityEngine.Rendering;

namespace Strigal.UI
{
    /// <summary>
    /// Проверка сборки. Включается только аргументом -strigalSmoke &lt;папка&gt; (Windows) или ?smoke=1 в адресе (Web).
    /// Windows: сохраняет в отдельную папку, а не в сейв игрока; снимает виды от первого лица, меряет кадры, бот проходит цикл виртуальными мышью и клавиатурой, затем игра закрывается. Web: пишет состояние в консоль, вводом управляет внешний скрипт.
    /// </summary>
    public sealed class SmokeProbe : MonoBehaviour
    {
        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        public Interactor interactor;
        public Hud hud;
        public ShopScreen shop;
        public Herd herd;
        public ShearController shear;
        public Strigal.World.FarmLook look;
        public StoryScreen story;
        public Strigal.World.RoomSeven seven;
        public Transform[] viewpoints;
        /// <summary>Какой финал следующий: после каждого сцена загружается заново.</summary>
        static int nextEnding, badEndings;
        string last;

        static string OutputDir()
        {
            var args = Environment.GetCommandLineArgs();
            var i = Array.IndexOf(args, "-strigalSmoke");
            return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
        }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void KeepPlayerSave()
        {
            var dir = OutputDir();
            if (dir != null) GameRoot.SaveDirectoryOverride = Path.Combine(dir, "save-" + DateTime.Now.ToString("HHmmss"));
        }

        IEnumerator Start()
        {
            var dir = OutputDir();
            var web = Application.platform == RuntimePlatform.WebGLPlayer && Application.absoluteURL.Contains("smoke=1");
            if (dir == null && !web) { enabled = false; yield break; }
            // чужое окно может забрать фокус в любой момент проверки, ввод бота от этого не зависит
            if (!web) UnityEngine.InputSystem.InputSystem.settings.backgroundBehavior = UnityEngine.InputSystem.InputSettings.BackgroundBehavior.IgnoreFocus;
            // числа в логе с точкой независимо от языка системы
            System.Globalization.CultureInfo.CurrentCulture = System.Globalization.CultureInfo.InvariantCulture;

            var rp = GraphicsSettings.currentRenderPipeline;
            Debug.Log("SMOKE_START unity=" + Application.unityVersion + " platform=" + Application.platform + " pipeline=" + (rp != null ? rp.GetType().Name : "builtin")
                + " version=" + Application.version + " api=" + SystemInfo.graphicsDeviceType + " gpu=" + SystemInfo.graphicsDeviceName);
            var missing = "";
            foreach (var lang in Strigal.Core.Localizer.Languages)
                foreach (var c in Resources.Load<TextAsset>("Localization/" + lang).text)
                    if (c > ' ' && !hud.font.HasCharacter(c) && missing.IndexOf(c) < 0) missing += c;
            Debug.Log("SMOKE_FONT " + hud.font.name + " missing=" + missing.Length);
            yield return new WaitForSecondsRealtime(1f);
            if (Asked("-strigalPerf", "perf=1")) yield return Perf(dir);
            else if (root.UiTest) yield return Screens(dir);
            else if (root.HerdTest > 0) yield return HerdLoad(dir);
            else if (root.GoldTest) yield return Gold(dir);
            else if (root.CrewTest) yield return Crew(dir);
            else if (root.PlansTest) yield return Plans(dir);
            else if (root.LookTest) yield return Look(dir);
            else if (root.StoryTest) yield return Story(dir);
            else if (!web && root.ToolTest) yield return Tools(dir);
            else if (!web) { yield return Shoot(dir); yield return Cycle(dir); }
            Debug.Log("SMOKE_OK frames=" + Time.frameCount);
            if (!web) Application.Quit(0);
        }

        static bool Asked(string argument, string query) => Array.IndexOf(Environment.GetCommandLineArgs(), argument) >= 0 || (Application.platform == RuntimePlatform.WebGLPlayer && Application.absoluteURL.Contains(query));

        /// <summary>
        /// Скорость: 20 секунд прогрева, затем три прогона по 60 секунд. Камера переходит по четырём местам фермы каждые 15 секунд.
        /// low1 — средняя скорость самого медленного процента кадров. Без вертикальной синхронизации.
        /// </summary>
        IEnumerator Perf(string dir)
        {
            session.CursorLock = new AlwaysLocked();
            session.RequestPlay();
            QualitySettings.vSyncCount = 0;
            var pen = herd.Pen;
            var spots = new[]
            {
                (new Vector3(-3, 0.05f, 4), -90f, 8f), (new Vector3(-3.6f, 0.05f, pen.min.z - 1.2f), -50f, 10f), (new Vector3(0, 0.05f, -10), 0f, 2f), (new Vector3(0, 0.05f, -8), 40f, 2f),
            };
            player.Teleport(spots[0].Item1, spots[0].Item2, spots[0].Item3);
            yield return new WaitForSecondsRealtime(20);
            var name = root.HerdTest > 0 ? root.HerdTest.ToString() : root.CrewTest ? "auto" : "new";
            for (var run = 1; run <= 3; run++)
            {
                var frames = new System.Collections.Generic.List<float>(200_000);
                var gc = GC.CollectionCount(0);
                float t0 = Time.realtimeSinceStartup, elapsed;
                var spot = -1;
                while ((elapsed = Time.realtimeSinceStartup - t0) < 60f)
                {
                    var now = Mathf.Min(3, (int)(elapsed / 15));
                    if (now != spot) { spot = now; player.Teleport(spots[spot].Item1, spots[spot].Item2, spots[spot].Item3); }
                    yield return null;
                    frames.Add(Time.unscaledDeltaTime * 1000);
                }
                frames.Sort();
                var worst = Mathf.Max(1, frames.Count / 100);
                float sum = 0;
                for (var i = frames.Count - worst; i < frames.Count; i++) sum += frames[i];
                Debug.Log("SMOKE_PERF case=" + name + " run=" + run + " sheep=" + root.Data.Sheep.Count + " seconds=" + elapsed.ToString("F1") + " frames=" + frames.Count + " avg_fps=" + (frames.Count / elapsed).ToString("F1")
                    + " low1_fps=" + (1000 * worst / sum).ToString("F1") + " p99_ms=" + frames[frames.Count * 99 / 100].ToString("F2") + " max_ms=" + frames[frames.Count - 1].ToString("F2") + " gc=" + (GC.CollectionCount(0) - gc)
                    + " unity_mb=" + UnityEngine.Profiling.Profiler.GetTotalReservedMemoryLong() / 1048576 + " managed_mb=" + GC.GetTotalMemory(false) / 1048576 + " size=" + Screen.width + "x" + Screen.height + " focus=" + Application.isFocused);
            }
        }

        IEnumerator Shoot(string dir)
        {
            Directory.CreateDirectory(dir);
            yield return Capture(Path.Combine(dir, "start.png"));
            session.CursorLock = new AlwaysLocked();
            session.RequestPlay();
            yield return new WaitForSecondsRealtime(0.5f);
            foreach (var v in viewpoints)
            {
                player.Teleport(v.position, v.eulerAngles.y, Mathf.DeltaAngle(0, v.eulerAngles.x));
                yield return new WaitForSecondsRealtime(0.6f);
                Debug.Log("SMOKE_VIEW " + v.name + " pos=" + player.transform.position.ToString("F2") + " target=" + (interactor.Target != null ? interactor.Target.stationId : "-"));
                yield return Capture(Path.Combine(dir, v.name + ".png"));
            }
            QualitySettings.vSyncCount = 0;
            player.Teleport(viewpoints[0].position, viewpoints[0].eulerAngles.y, 0);
            yield return new WaitForSecondsRealtime(1f);
            float t0 = Time.realtimeSinceStartup, worst = 0;
            var frames = 0;
            while (Time.realtimeSinceStartup - t0 < 5f) { yield return null; frames++; worst = Mathf.Max(worst, Time.unscaledDeltaTime); }
            Debug.Log("SMOKE_FPS avg=" + (frames / (Time.realtimeSinceStartup - t0)).ToString("F0") + " worst_ms=" + (worst * 1000).ToString("F1") + " size=" + Screen.width + "x" + Screen.height + " vsync=off view=" + viewpoints[0].name);
        }

        /// <summary>
        /// Нагрузка стада: в каждом виде 6 секунд. main_ms — время главного потока от начала Update до конца отрисовки кадра
        /// (в Web сюда входит и отправка команд видеокарте), frame — промежуток между кадрами.
        /// </summary>
        IEnumerator HerdLoad(string dir)
        {
            if (dir != null) Directory.CreateDirectory(dir);
            session.CursorLock = new AlwaysLocked();
            session.RequestPlay();
            QualitySettings.vSyncCount = 0;
            yield return new WaitForSecondsRealtime(2f);
            var pen = herd.Pen;
            foreach (var (name, pos, yaw, pitch) in new[]
            {
                ("gate", new Vector3(-3, 0.05f, 4), -90f, 8f), ("middle", new Vector3(pen.center.x, 0.05f, 4), -45f, 12f),
                ("corner", new Vector3(-3.6f, 0.05f, pen.min.z - 1.2f), -50f, 10f), ("away", new Vector3(0, 0.05f, -8), 40f, 2f),
            })
            {
                player.Teleport(pos, yaw, pitch);
                yield return new WaitForSecondsRealtime(1f);
                var frames = new System.Collections.Generic.List<float>();
                double main = 0;
                int gc = GC.CollectionCount(0);
                var end = new WaitForEndOfFrame();
                var clock = new System.Diagnostics.Stopwatch();
                float t0 = Time.realtimeSinceStartup;
                while (Time.realtimeSinceStartup - t0 < 6f)
                {
                    yield return null;
                    clock.Restart();
                    frames.Add(Time.unscaledDeltaTime * 1000);
                    yield return end;
                    main += clock.Elapsed.TotalMilliseconds;
                }
                frames.Sort();
                string F(float v) => v.ToString("F2");
                Debug.Log("SMOKE_HERD sheep=" + root.Data.Sheep.Count + " view=" + name + " fps=" + F(frames.Count / (Time.realtimeSinceStartup - t0)) + " frame_p50=" + F(frames[frames.Count / 2])
                    + " frame_p99=" + F(frames[frames.Count * 99 / 100]) + " frame_max=" + F(frames[frames.Count - 1]) + " main_ms=" + F((float)(main / frames.Count)) + " gc=" + (GC.CollectionCount(0) - gc)
                    + " near=" + herd.NearCount + " far=" + herd.far.Drawn + " unity_mb=" + UnityEngine.Profiling.Profiler.GetTotalReservedMemoryLong() / 1048576
                    + " managed_mb=" + GC.GetTotalMemory(false) / 1048576 + " size=" + Screen.width + "x" + Screen.height);
                if (dir != null) yield return Capture(Path.Combine(dir, "herd" + root.Data.Sheep.Count + "_" + name + ".png"));
            }
        }

        /// <summary>Все шесть инструментов: снимок во время среза и время одной овцы.</summary>
        IEnumerator Tools(string dir)
        {
            session.CursorLock = new AlwaysLocked();
            session.RequestPlay();
            yield return new WaitForSecondsRealtime(0.5f);
            var bot = new FarmBot(root, session, player, interactor, herd, shear, shop) { Shot = n => Capture(Path.Combine(dir, n + ".png")), KeepPlaying = true };
            yield return bot.Gallery();
            yield return bot.Calibrate(false);
            yield return bot.Calibrate(true);
            bot.Dispose();
            foreach (var line in bot.Log) Debug.Log("SMOKE_BOT " + line);
            Debug.Log(bot.Error == null ? "SMOKE_TOOLS PASS" : "SMOKE_TOOLS FAIL " + bot.Error);
        }

        /// <summary>Золото: собака ставит овцу на свой стол, бот стрижёт и сдаёт, гладит собаку.</summary>
        IEnumerator Gold(string dir)
        {
            session.CursorLock = new AlwaysLocked();
            session.RequestPlay();
            yield return new WaitForSecondsRealtime(0.5f);
            var bot = new FarmBot(root, session, player, interactor, herd, shear, shop) { KeepPlaying = true };
            if (dir != null) bot.Shot = n => Capture(Path.Combine(dir, n + ".png"));
            yield return bot.GoldCycle();
            bot.Dispose();
            foreach (var line in bot.Log) Debug.Log("SMOKE_BOT " + line);
            Debug.Log(bot.Error == null ? "SMOKE_GOLD PASS" : "SMOKE_GOLD FAIL " + bot.Error);
        }

        /// <summary>Шесть планов подряд до двери №7.</summary>
        IEnumerator Plans(string dir)
        {
            session.CursorLock = new AlwaysLocked();
            session.RequestPlay();
            yield return new WaitForSecondsRealtime(0.5f);
            var bot = new FarmBot(root, session, player, interactor, herd, shear, shop) { KeepPlaying = true };
            if (dir != null) bot.Shot = n => Capture(Path.Combine(dir, n + ".png"));
            player.Teleport(new Vector3(6, 0.05f, -9.5f), 90, 0);
            yield return bot.Frames(30);
            if (bot.Shot != null) yield return bot.Shot("door_locked");
            yield return bot.PlansCycle();
            bot.Dispose();
            foreach (var line in bot.Log) Debug.Log("SMOKE_BOT " + line);
            Debug.Log(bot.Error == null ? "SMOKE_PLANS PASS" : "SMOKE_PLANS FAIL " + bot.Error);
        }

        /// <summary>Меню, настройки, статистика и экран игры на обоих языках; всё нажимает бот мышью и клавишами.</summary>
        IEnumerator Screens(string dir)
        {
            if (dir != null) Directory.CreateDirectory(dir);
            var bad = 0;
            void Check(bool ok, string what) { if (!ok) { bad++; Debug.Log("SMOKE_UI_MISS " + what); } }
            var settings = hud.settings;
            var stats = hud.GetComponent<StatsScreen>();
            var was = (root.Text.Language, GameSettings.Hud);
            session.CursorLock = new AlwaysLocked();
            var bot = new FarmBot(root, session, player, interactor, herd, shear, shop);
            IEnumerator Shot(string name) { yield return bot.Frames(5); if (dir != null) yield return Capture(Path.Combine(dir, "ui_" + root.Text.Language + "_" + name + ".png")); }
            for (var n = 0; n < 2; n++)
            {
                Check(hud.MenuVisible, "menu");
                yield return Shot("menu");
                yield return bot.Click(hud.MenuItem("menu.settings"));
                Check(settings.Visible, "settings");
                yield return Shot("settings");
                yield return bot.Press(UnityEngine.InputSystem.Key.Escape);
                Check(!settings.Visible && hud.MenuVisible, "back to menu");
                session.RequestPlay();
                // минута измерения идёт по часам игры: на занятом компьютере они отстают от настоящих
                if (n == 0) for (var t = Time.realtimeSinceStartup; !root.Farm.Flow.Measured && Time.realtimeSinceStartup - t < 150;) yield return null;
                yield return new WaitForSecondsRealtime(2);
                Check(session.State == PlayState.Playing, "play");
                foreach (var size in new[] { 80, 100, 120 }) { GameSettings.SetHud(size); settings.Close(); yield return Shot("hud" + size); }
                yield return bot.Press(UnityEngine.InputSystem.Key.Tab);
                yield return bot.Frames(5);
                Check(stats.Visible, "stats");
                Check(root.Farm.Flow.Measured && root.Farm.Flow.AutoGramsPerMinute > 0 && root.Farm.Flow.ManualGramsPerMinute == 0, "flow");
                yield return Shot("stats");
                Debug.Log("SMOKE_UI_STATS " + stats.Values.Replace("\n", " | "));
                yield return bot.Press(UnityEngine.InputSystem.Key.Tab);
                yield return bot.Frames(5);
                Check(!stats.Visible && session.State == PlayState.Playing, "stats closed");
                session.Pause();
                yield return bot.Frames(5);
                root.ToggleLanguage();
            }
            bot.Dispose();
            GameSettings.SetHud(was.Hud);
            if (root.Text.Language != was.Language) root.ToggleLanguage();
            Debug.Log(bad == 0 ? "SMOKE_UI PASS" : "SMOKE_UI FAIL " + bad);
        }

        /// <summary>Пять финалов подряд, каждый с чистого помещения №7. После титров игра сама возвращается в меню.</summary>
        IEnumerator Story(string dir)
        {
            if (dir != null) Directory.CreateDirectory(dir);
            var id = EndingIds.All[nextEnding];
            if (nextEnding > 0 && (!hud.MenuVisible || session.Started)) { badEndings++; Debug.Log("SMOKE_STORY_MISS no menu after the ending"); }
            session.CursorLock = new AlwaysLocked();
            session.RequestPlay();
            yield return new WaitForSecondsRealtime(0.5f);
            var bot = new FarmBot(root, session, player, interactor, herd, shear, shop) { KeepPlaying = true };
            if (dir != null) bot.Shot = n => Capture(Path.Combine(dir, n + ".png"));
            if (nextEnding == 0)
            {
                yield return bot.Press(UnityEngine.InputSystem.Key.L);
                yield return bot.Frames(10);
                if (story.Showing != "mail") badEndings++;
                if (dir != null) yield return bot.Shot("mail");
                yield return bot.Press(UnityEngine.InputSystem.Key.L);
                yield return bot.Frames(10);
                if (story.Showing != "") badEndings++;
            }
            yield return bot.EndingCycle(id, story, nextEnding == 0);
            if (bot.Error != null) badEndings++;
            if (!story.CreditsDrawn) { badEndings++; Debug.Log("SMOKE_STORY_MISS credits are not drawn"); }
            Debug.Log("SMOKE_STORY ending=" + id + " " + (bot.Error == null ? "ok" : "FAIL " + bot.Error));
            nextEnding++;
            if (nextEnding < EndingIds.All.Count)
            {
                yield return bot.Click(story.CreditsBackRect);
                bot.Dispose();
                yield return new WaitForSecondsRealtime(60);
                badEndings++;
            }
            bot.Dispose();
            root.Meta.Endings.Add(EndingIds.Positive);
            story.OpenGallery();
            yield return new WaitForSecondsRealtime(0.5f);
            if (dir != null) yield return Capture(Path.Combine(dir, "gallery.png"));
            Debug.Log(badEndings == 0 ? "SMOKE_STORY PASS" : "SMOKE_STORY FAIL " + badEndings);
        }

        /// <summary>Шесть видов фермы: снимки с одних и тех же мест и проверка, что все точки взаимодействия достижимы.</summary>
        IEnumerator Look(string dir)
        {
            if (dir != null) Directory.CreateDirectory(dir);
            session.CursorLock = new AlwaysLocked();
            session.RequestPlay();
            var bad = 0;
            for (var stage = 0; stage < Strigal.World.FarmLook.Stages; stage++)
            {
                root.ShowStage(stage);
                yield return new WaitForSecondsRealtime(1.5f);
                if (look.Stage != stage) bad++;
                foreach (var (name, pos, yaw, pitch) in new[]
                {
                    ("entry", new Vector3(0, 0.05f, -11), 4f, 0f), ("intake", new Vector3(6.2f, 0.05f, 3.4f), 32f, 2f), ("shop", new Vector3(3.2f, 0.05f, -5.6f), 62f, 0f),
                    ("pen", new Vector3(-3.4f, 0.05f, -3), -28f, 2f), ("west", new Vector3(-24, 0.05f, -10.5f), 62f, 0f), ("deliver", new Vector3(9, 0.05f, 4.8f), 0f, 6f),
                })
                {
                    player.Teleport(pos, yaw, pitch);
                    yield return new WaitForSecondsRealtime(0.5f);
                    if (dir != null) yield return Capture(Path.Combine(dir, "look" + (stage + 1) + "_" + name + ".png"));
                }
                foreach (var (id, pos, aim) in new[]
                {
                    (Strigal.Core.StationIds.Pen, new Vector3(-3.4f, 0.05f, 4), new Vector3(-5, 0.9f, 4)), (Strigal.Core.StationIds.Table, new Vector3(0, 0.1f, 5.6f), new Vector3(0, 0.7f, 7)),
                    (Strigal.Core.StationIds.Intake, new Vector3(9, 0.05f, 4.8f), new Vector3(9, 1, 7)), (Strigal.Core.StationIds.Shop, new Vector3(5.4f, 0.05f, -3), new Vector3(7.5f, 1, -3)),
                    (Strigal.Core.StationIds.Door, new Vector3(9.6f, 0.05f, -9.5f), new Vector3(12.5f, 1.2f, -9.5f)),
                })
                {
                    var d = aim - (pos + Vector3.up * 1.65f);
                    player.Teleport(pos, Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg, -Mathf.Atan2(d.y, new Vector2(d.x, d.z).magnitude) * Mathf.Rad2Deg);
                    // калитку может как раз проходить овца: точка должна вернуться сама
                    var hit = "-";
                    for (var t = 0f; t < 12 && hit != id; t += 0.25f) { yield return new WaitForSecondsRealtime(0.25f); hit = interactor.Target != null ? interactor.Target.stationId : "-"; }
                    if (hit != id) { bad++; Debug.Log("SMOKE_LOOK_MISS stage=" + (stage + 1) + " want=" + id + " got=" + hit); }
                }
                if (stage == 1) yield return Portraits(dir);
                Debug.Log("SMOKE_LOOK stage=" + (stage + 1) + " sheep=" + root.Data.Sheep.Count + " pieces=" + System.Linq.Enumerable.Count(look.pieces, x => x.thing.activeSelf));
            }
            Debug.Log(bad == 0 ? "SMOKE_LOOK PASS" : "SMOKE_LOOK FAIL " + bad);
        }

        /// <summary>Крупно: нетронутая овца, наполовину остриженная, остриженная и собака.</summary>
        IEnumerator Portraits(string dir)
        {
            var three = System.Linq.Enumerable.ToArray(System.Linq.Enumerable.Take(System.Linq.Enumerable.Where(herd.Agents, a => Mathf.Abs(a.Position.z - 4) < 2.2f && a.Record.State == SheepState.ReadyNormal), 3));
            for (var i = 0; i < 35; i++) three[1].Record.Wool[i * 2] = 0;
            for (var i = 0; i < 70; i++) three[2].Record.Wool[i] = 0;
            for (var i = 0; i < 3 && dir != null; i++)
            {
                var at = three[i].Position;
                var from = new Vector3(at.x + 0.9f, 0.05f, 4 + (at.z > 4 ? -0.4f : 0.4f));
                var d = at + Vector3.up * 0.65f - (from + Vector3.up * 1.65f);
                player.Teleport(from, Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg, -Mathf.Atan2(d.y, new Vector2(d.x, d.z).magnitude) * Mathf.Rad2Deg);
                yield return new WaitForSecondsRealtime(0.4f);
                yield return Capture(Path.Combine(dir, "sheep_" + (root.CurlyWool ? "curly_" : "plain_") + new[] { "full", "half", "shorn" }[i] + ".png"));
            }
            player.Teleport(new Vector3(0, 0.05f, -9), 0, 25);
            for (var i = 0; i < 4 && dir != null; i++)
            {
                yield return new WaitForSecondsRealtime(i == 0 ? 0.7f : 1.6f);
                var d = herd.dog.transform.position + Vector3.up * 0.4f - (player.transform.position + Vector3.up * 1.65f);
                player.Teleport(player.transform.position, Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg, Mathf.Min(60, -Mathf.Atan2(d.y, new Vector2(d.x, d.z).magnitude) * Mathf.Rad2Deg));
                if (i == 3) { herd.dog.Use(player); yield return new WaitForSecondsRealtime(0.3f); }
                yield return null;
                Debug.Log("SMOKE_DOG clip=" + herd.dog.Clip + " distance=" + new Vector2(d.x, d.z).magnitude.ToString("F1"));
                yield return Capture(Path.Combine(dir, "dog_" + i + "_" + herd.dog.Clip + ".png"));
            }
        }

        /// <summary>Работа всех станций две минуты: снимки, выпуск за минуту и что его сдерживает.</summary>
        IEnumerator Crew(string dir)
        {
            session.CursorLock = new AlwaysLocked();
            session.RequestPlay();
            var auto = root.Farm.AutoStations > 0;
            if (auto) player.Teleport(new Vector3(-4.3f, 0.05f, 15.5f), 40, 4);
            else player.Teleport(new Vector3(4.5f, 0.05f, 11.9f), 20, 14);
            for (var i = 1; i <= 8; i++)
            {
                yield return new WaitForSecondsRealtime(15);
                var c = root.Farm.Crew;
                Debug.Log("SMOKE_CREW sec=" + i * 15 + " sheep_per_min=" + c.SheepPerMinute + " grams_per_min=" + c.GramsPerMinute + " limit=" + c.Main + " fact=" + root.Data.FactGrams + " coins=" + root.Data.Coins + " cargo=" + System.Linq.Enumerable.Sum(root.Data.Cargo.Values));
                if (dir == null) continue;
                yield return Capture(Path.Combine(dir, (auto ? "auto_" : "crew_") + i + ".png"));
                if (auto)
                {
                    if (i == 2) player.Teleport(new Vector3(-3.6f, 0.05f, 23.75f), 90, 4);
                    if (i == 3) player.Teleport(new Vector3(5, 0.05f, 23.2f), 60, -6);
                    if (i == 4) player.Teleport(new Vector3(-3.4f, 0.05f, 2), -20, -4);
                    if (i == 5) player.Teleport(new Vector3(14.8f, 0.05f, 12.6f), -20, -6);
                    if (i == 6) player.Teleport(new Vector3(0, 0.05f, -9), 0, 0);
                    continue;
                }
                if (i == 3) player.Teleport(new Vector3(-3.4f, 0.05f, 8.5f), 40, 10);
                if (i == 5) player.Teleport(new Vector3(-1, 0.05f, 11.4f), 75, 12);
            }
            Debug.Log(root.Data.FactGrams > 0 ? "SMOKE_CREW PASS" : "SMOKE_CREW FAIL nothing delivered");
        }

        IEnumerator Cycle(string dir)
        {
            QualitySettings.vSyncCount = 1;
            player.Teleport(viewpoints[0].position, 0, 0);
            var bot = new FarmBot(root, session, player, interactor, herd, shear, shop) { Shot = n => Capture(Path.Combine(dir, n + ".png")), KeepPlaying = true };
            yield return bot.FullCycle();
            bot.Dispose();
            foreach (var line in bot.Log) Debug.Log("SMOKE_BOT " + line);
            Debug.Log(bot.Error == null ? "SMOKE_CYCLE PASS" : "SMOKE_CYCLE FAIL " + bot.Error);
        }

        static IEnumerator Capture(string path)
        {
            ScreenCapture.CaptureScreenshot(path);
            yield return new WaitForSecondsRealtime(0.4f);
        }

        void Update()
        {
            if (Application.platform != RuntimePlatform.WebGLPlayer) return;
            var p = player.transform.position;
            var state = "SMOKE_STATE state=" + session.State + " menu=" + hud.MenuVisible + " lockFailed=" + session.LockFailed + " x=" + p.x.ToString("F1") + " y=" + p.y.ToString("F1") + " z=" + p.z.ToString("F1")
                + " yaw=" + player.Yaw.ToString("F1") + " pitch=" + player.Pitch.ToString("F1") + " target=" + (interactor.Target != null ? interactor.Target.stationId : "-")
                + Shop() + " save=" + root.SaveStatusKey + " used=" + string.Join(",", root.Data.StationsUsed) + Cycle() + " screen=" + Screen.width + "x" + Screen.height;
            if (state == last) return;
            last = state;
            Debug.Log(state);
        }

        /// <summary>Открытый магазин: выбранная карточка и места всех кнопок в долях экрана сверху вниз, чтобы скрипт нажимал их мышью.</summary>
        string Shop()
        {
            if (!shop.Visible) return " shop=-";
            string At(string name, RectTransform r) => name + ":" + (r.position.x / Screen.width).ToString("F3") + ":" + (1 - r.position.y / Screen.height).ToString("F3");
            var cards = At("buy", shop.BuyButton);
            foreach (var n in root.Farm.Balance.Catalog.Nodes) cards += "," + At(n.Id, shop.CardOf(n.Id));
            return " shop=" + shop.Selected + " block=" + root.Farm.Shop.Check(shop.Selected) + " ui=" + cards;
        }

        /// <summary>Состояние цикла и точка, куда вести инструмент: ввод подаёт внешний скрипт через браузер.</summary>
        string Cycle()
        {
            var farm = root.Farm;
            var led = farm.Led;
            var onTable = farm.OnTable;
            var aim = "-";
            if (shear.NextAim(out var point))
            {
                var d = point - player.head.position;
                aim = (Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg).ToString("F1") + "," + (-Mathf.Atan2(d.y, new Vector2(d.x, d.z).magnitude) * Mathf.Rad2Deg).ToString("F1");
            }
            return " led=" + (led != null ? led.State.ToString() : "-") + " table=" + (onTable != null ? onTable.Id : "-")
                + " shorn=" + (onTable != null ? Farm.ShornPermille(onTable) : 0) + " aim=" + aim + " cutting=" + shear.Cutting
                + " bag=" + farm.State.BagGrams + " coins=" + farm.State.Coins + " fact=" + farm.State.FactGrams + " credited=" + farm.State.CreditedGrams + " plans=" + farm.State.PlansCompleted + " sharp=" + (farm.State.SpeedLevel > 0) + " speed=" + farm.State.SpeedLevel + " width=" + farm.State.WidthLevel + " tool=" + farm.State.SelectedTool
                + " tools=" + string.Join(",", farm.State.Tools) + " motor=" + shear.MotorRunning + " grams=" + (onTable != null ? onTable.GramsTaken : 0)
                + " ready=" + farm.Count(SheepState.ReadyNormal) + " turn=" + herd.table.turntable.localEulerAngles.y.ToString("F0");
        }

        sealed class AlwaysLocked : ICursorLock
        {
            public bool IsLocked => true;
            public void Request() { }
            public void Release() { }
        }
    }
}
