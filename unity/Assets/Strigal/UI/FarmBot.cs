using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using Strigal.World;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

namespace Strigal.UI
{
    /// <summary>
    /// Проверочный бот: играет виртуальными клавиатурой и мышью через тот же ввод и контроллер, что и человек.
    /// Один и тот же код идёт в PlayMode-тестах и в проверке сборки. Его время — время бота, не человека.
    /// </summary>
    public sealed class FarmBot : IDisposable
    {
        const float TurnPerSecond = 260f, ShearTurnPerSecond = 70f;

        readonly GameRoot root;
        readonly PlaySession session;
        readonly PlayerController player;
        readonly Interactor interactor;
        readonly Herd herd;
        readonly ShearController shear;
        readonly ShopScreen shop;
        readonly Keyboard keyboard;
        readonly Mouse mouse;
        readonly PenGate gate;
        Key held;
        bool button;
        Vector2 delta, pointer;
        float scroll;

        public string Error { get; private set; }
        public readonly List<string> Log = new List<string>();
        /// <summary>Съёмка: имя кадра.</summary>
        public Func<string, IEnumerator> Shot;
        /// <summary>Вызывается каждый кадр.</summary>
        public Action OnFrame;
        /// <summary>В сборке: вернуться в игру, если окно потеряло фокус.</summary>
        public bool KeepPlaying;
        /// <summary>Игровое время без пауз.</summary>
        public float Clock { get; private set; }
        public Farm Farm => root.Farm;

        public FarmBot(GameRoot root, PlaySession session, PlayerController player, Interactor interactor, Herd herd, ShearController shear, ShopScreen shop)
        {
            this.root = root; this.session = session; this.player = player; this.interactor = interactor; this.herd = herd; this.shear = shear; this.shop = shop;
            gate = UnityEngine.Object.FindFirstObjectByType<PenGate>();
            keyboard = InputSystem.AddDevice<Keyboard>("BotKeyboard");
            mouse = InputSystem.AddDevice<Mouse>("BotMouse");
        }

        public void Dispose()
        {
            InputSystem.RemoveDevice(keyboard);
            InputSystem.RemoveDevice(mouse);
        }

        void Check(bool ok, string what) { if (!ok) Fail("expected: " + what); }
        void Fail(string why) => Error ??= why + " at " + player.transform.position + " target " + (interactor.Target != null ? interactor.Target.stationId : "-");

        /// <summary>Отправить ввод и прожить один кадр.</summary>
        public IEnumerator Frame()
        {
            if (KeepPlaying)
            {
                InputSystem.settings.backgroundBehavior = InputSettings.BackgroundBehavior.IgnoreFocus;
                while (!session.Running && !session.Blocked) { session.RequestPlay(); yield return null; }
            }
            InputSystem.QueueStateEvent(keyboard, held == Key.None ? new KeyboardState() : new KeyboardState(held));
            var state = new MouseState { position = pointer, delta = delta, scroll = new Vector2(0, scroll) };
            InputSystem.QueueStateEvent(mouse, button ? state.WithButton(MouseButton.Left) : state);
            delta = Vector2.zero;
            scroll = 0;
            yield return null;
            Clock += Time.deltaTime;
            OnFrame?.Invoke();
        }

        public IEnumerator Frames(int n) { while (n-- > 0) yield return Frame(); }

        /// <summary>Один шаг поворота к точке.</summary>
        /// <returns>true, если уже смотрим на неё.</returns>
        bool Turn(Vector3 point, float perSecond, float tolerance)
        {
            var d = point - player.head.position;
            var yaw = Mathf.DeltaAngle(player.Yaw, Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg);
            var pitch = -Mathf.Atan2(d.y, new Vector2(d.x, d.z).magnitude) * Mathf.Rad2Deg - player.Pitch;
            var step = Vector2.ClampMagnitude(new Vector2(yaw, -pitch), perSecond * Mathf.Min(Time.deltaTime, 0.05f));
            delta = step / (player.tuning.degreesPerPixel * root.Sensitivity);
            return Mathf.Abs(yaw) < tolerance && Mathf.Abs(pitch) < tolerance;
        }

        public IEnumerator LookAt(Vector3 point)
        {
            for (var t = Clock; Clock - t < 8;) { if (Turn(point, TurnPerSecond, 0.4f)) yield break; yield return Frame(); }
            Fail("cannot look at " + point);
        }

        public IEnumerator WalkTo(float x, float z)
        {
            if (Error != null) yield break;
            var goal = new Vector3(x, 0, z);
            yield return LookAt(goal + Vector3.up * player.head.position.y);
            float t = Clock, limit = 4 + Flat(goal) / player.tuning.walkSpeed * 1.5f;
            held = Key.W;
            while (Flat(goal) > 0.15f && Clock - t < limit)
            {
                if (Flat(goal) > 0.5f) Turn(goal + Vector3.up * player.head.position.y, TurnPerSecond, 1);
                yield return Frame();
            }
            held = Key.None;
            yield return Frames(3);
            if (Flat(goal) > 0.5f) Fail("cannot walk to " + goal);
        }

        float Flat(Vector3 p) => new Vector2(p.x - player.transform.position.x, p.z - player.transform.position.z).magnitude;

        public IEnumerator Press(Key key)
        {
            held = key;
            yield return Frames(2);
            held = Key.None;
            yield return Frames(2);
        }

        public IEnumerator Use(Vector3 aim, string stationId)
        {
            if (Error != null) yield break;
            yield return LookAt(aim);
            yield return Frames(2);
            if (interactor.Target == null || interactor.Target.stationId != stationId) { Fail("no target " + stationId + ", ray hits " + RayInfo()); yield break; }
            yield return Press(Key.E);
        }

        string RayInfo() => Physics.Raycast(player.head.position, player.head.forward, out var h, 10, ~(1 << 2), QueryTriggerInteraction.Collide) ? h.collider.name + " d=" + h.distance + " of " + h.collider.transform.parent : "nothing";

        IEnumerator Snap(string name) { if (Shot != null && Error == null) yield return Shot(name); }

        /// <summary>От любой рабочей точки: в загон за овцой и с ней к столу.</summary>
        public IEnumerator Fetch(bool shots = false)
        {
            if (Error != null) yield break;
            yield return WalkTo(-3.4f, 4);
            if (!gate.IsOpen) { yield return Use(new Vector3(-5, 0.9f, 4), StationIds.Pen); yield return Frames(30); }
            yield return WalkTo(-7.4f, 4);
            for (var t = Clock; Farm.Count(SheepState.ReadyNormal) == 0;) { if (Clock - t > 120) { Fail("no ready sheep"); yield break; } yield return Frame(); }
            var sheep = herd.Agents.Where(a => a.Record.State == SheepState.ReadyNormal).OrderBy(a => Flat(a.Position)).First();
            yield return WalkTo(Mathf.Max(sheep.Position.x, herd.Pen.min.x + 1), 4);
            if (shots) yield return Snap("cycle_pen");
            yield return Use(sheep.Position + Vector3.up * 0.7f, sheep.Record.Id);
            if (Error == null && Farm.Led != sheep.Record) Fail("sheep did not follow");
            yield return WalkTo(-7.4f, 4);
            yield return WalkTo(-3.4f, 4);
            if (shots) { yield return LookAt(sheep.Position + Vector3.up * 0.6f); yield return Snap("cycle_lead"); }
            yield return WalkTo(0, 5.85f);
            for (var t = Clock; Error == null && sheep.Record.State != SheepState.InTransit;) { if (Clock - t > 10) Fail("sheep did not come"); yield return Frame(); }
            yield return Use(new Vector3(0, 0.8f, 7.1f), StationIds.Table);
            if (Error == null && Farm.OnTable != sheep.Record) Fail("sheep is not on the table");
            yield return Frames(30);
        }

        /// <summary>Овца на том столе, возле которого стоит бот.</summary>
        SheepRecord Here => Farm.On(Flat(herd.goldTable.transform.position) < Flat(herd.table.transform.position) ? StationIds.GoldTable : StationIds.Table);

        /// <summary>Золотой цикл в тестовом режиме: собака приводит сама, игрок только стрижёт и сдаёт.</summary>
        public IEnumerator GoldCycle()
        {
            yield return WalkTo(-3.4f, 4);
            yield return LookAt(new Vector3(-9, 1, 4));
            yield return Snap("gold_pen");
            var started = Clock;
            while (Error == null && Farm.On(StationIds.GoldTable) == null) { if (Clock - started > 60) Fail("the dog did not bring the golden sheep"); yield return Frame(); }
            Log.Add("dog_delivery_s=" + (Clock - started).ToString("F1"));
            var coins = Farm.State.Coins;
            var fact = Farm.State.FactGrams + Farm.State.BagGrams;
            var from = Clock;
            yield return ShearGold();
            Log.Add("gold_sheep_s=" + (Clock - from).ToString("F1") + " grams=" + (Farm.State.FactGrams + Farm.State.BagGrams - fact) + " coins=" + (Farm.State.Coins - coins));
            if (Error == null && Farm.State.FactGrams + Farm.State.BagGrams - fact != Farm.Balance.SheepYieldGrams * Farm.Balance.GoldYieldFactor) Fail("wrong golden mass");
            // собака у следующей золотой или рядом: подойти и погладить
            yield return WalkTo(0, 3.8f);
            // после доставки собака на миг замирает и бежит к игроку: ждать, пока она постоит
            float t0 = Clock, still = Clock;
            while (Error == null && Clock - still < 0.8f) { if (herd.dog.IsMoving || herd.dog.Leading) still = Clock; if (Clock - t0 > 60) Fail("the dog never stops"); yield return Frame(); }
            var d = herd.dog.transform.position;
            if (d.x < -5) { yield return WalkTo(-3.4f, 4); yield return WalkTo(Mathf.Min(-6.4f, d.x + 1.2f), 4); }
            yield return Use(herd.dog.transform.position + Vector3.up * 0.45f, StationIds.Dog);
            yield return Snap("dog");
        }

        /// <summary>Подойти к золотому столу и остричь золотую овцу, сдавая мешок по мере заполнения.</summary>
        public IEnumerator ShearGold()
        {
            for (var trips = 0; Error == null && trips < 12; trips++)
            {
                yield return WalkTo(-1.5f, -2.6f);
                yield return WalkTo(-2.9f, -4.15f);
                yield return LookAt(herd.goldTable.transform.position + Vector3.up * 0.9f);
                if (trips == 0) { yield return Frames(30); yield return Snap("gold_close"); }
                if (Shot != null) { yield return Shear(() => Here != null && Farm.ShornPermille(Here) > 900); yield return Snap("gold_shorn"); }
                yield return Shear();
                yield return Snap("gold_shear");
                var done = Here == null;
                yield return WalkTo(-1.5f, -2.6f);
                yield return WalkTo(0, 3.8f);
                yield return Deliver();
                if (done) yield break;
                yield return WalkTo(0, 3.8f);
            }
            Fail("golden sheep is not finished");
        }

        /// <summary>Стричь овцу на столе, пока не закончится, не заполнится мешок или stop не вернёт true.</summary>
        public IEnumerator Shear(Func<bool> stop = null)
        {
            if (Error != null) yield break;
            float started = Clock, idle = 0;
            while (Here != null && Farm.BagRoom > 0 && (stop == null || !stop()))
            {
                if (Clock - started > 240) { Fail("shearing takes too long, shorn " + Farm.ShornPermille(Here)); break; }
                button = true;
                if (shear.NextAim(out var point)) Turn(point, ShearTurnPerSecond, 1);
                else
                {
                    scroll = 1;
                    yield return Frame();
                    for (var t = Clock; Clock - t < 0.1f;) yield return Frame();
                }
                yield return Frame();
                idle = shear.Cutting ? 0 : idle + Time.deltaTime;
                if (idle > 1) { button = false; idle = 0; yield return Frames(2); } // после паузы кнопку надо нажать заново
            }
            button = false;
            yield return Frames(3);
        }

        /// <summary>Только для проверочного режима планов: перед каждой сдачей зачёт подводится к порогу, последние граммы сдаёт бот.</summary>
        public IEnumerator PlansCycle()
        {
            var farm = root.Farm;
            var door = UnityEngine.Object.FindFirstObjectByType<DoorSeven>();
            yield return WalkTo(2, -7);
            yield return WalkTo(2, 2);
            for (var i = 0; i < farm.Balance.Plans.Plans.Count; i++)
            {
                Check(!door.IsOpen, "door 7 is locked before plan " + (i + 1));
                farm.State.CreditedGrams = Math.Max(farm.State.CreditedGrams, farm.Plan.ThresholdGrams - farm.Plan.CreditFactor * 1500);
                farm.State.BagGrams = 2000;
                yield return Deliver();
                Check(farm.State.PlansCompleted == i + 1, "plan " + (i + 1) + " is complete");
                for (var t = Clock; farm.NextMilestone != null && Clock - t < 30;) yield return Frame();
                Check(farm.NextMilestone == null, "event of plan " + (i + 1) + " is given");
                Log.Add("plan=" + (i + 1) + " credited_t=" + farm.State.CreditedGrams / 1_000_000 + " events=" + farm.State.MilestonesGiven);
                yield return Frames(20);
                if (Shot != null) yield return Shot("plan_" + (i + 1));
            }
            yield return WalkTo(2, 2);
            yield return WalkTo(2, -9.5f);
            yield return LookAt(new Vector3(11.5f, 1.4f, -9.5f));
            for (var t = Clock; !door.Settled && Clock - t < 10;) yield return Frame();
            Check(door.IsOpen && door.Settled, "door 7 is open");
            if (Shot != null) yield return Shot("door_open_far");
            yield return WalkTo(9.2f, -9.5f);
            yield return LookAt(new Vector3(12.5f, 1.2f, -9.5f));
            if (Shot != null) yield return Shot("door_open");
        }

        public IEnumerator Deliver()
        {
            yield return WalkTo(0, 4);
            yield return WalkTo(9, 4.8f);
            yield return Use(new Vector3(9, 1, 7), StationIds.Intake);
        }

        /// <summary>Открыть магазин у прилавка, купить один уровень мышью и вернуться в игру.</summary>
        public IEnumerator Buy(string id, bool expectRefusal = false)
        {
            yield return OpenShop();
            if (Error != null) yield break;
            var level = Farm.Shop.Level(id);
            yield return Click(shop.CardOf(id));
            if (shop.Selected != id) { Fail("card " + id + " was not selected"); yield break; }
            yield return Click(shop.BuyButton);
            if (Farm.Shop.Level(id) - level != (expectRefusal ? 0 : 1)) Fail("purchase of " + id + ": " + Farm.Shop.Check(id));
            yield return Snap("shop_" + id);
            yield return CloseShop();
        }

        public IEnumerator OpenShop()
        {
            yield return WalkTo(5.4f, -3);
            yield return Use(new Vector3(7.5f, 1, -3), StationIds.Shop);
            if (Error == null && (session.State != PlayState.Browsing || !shop.Visible)) Fail("shop did not open");
        }

        public IEnumerator CloseShop()
        {
            yield return Press(Key.E);
            yield return Frames(3);
            if (session.State != PlayState.Playing || shop.Visible) Fail("shop did not close");
        }

        public IEnumerator Click(RectTransform target)
        {
            pointer = target.position;
            yield return Frames(3);
            button = true;
            yield return Frames(2);
            button = false;
            yield return Frames(2);
        }

        public void HoldShear(bool down) => button = down;

        /// <summary>Готовая овца сразу на столе, без ходьбы: одинаковые условия для замера инструментов.</summary>
        public IEnumerator PutSheepOnTable()
        {
            for (var t = Clock; Farm.OnTable != null || Farm.Count(SheepState.ReadyNormal) == 0;) { if (Clock - t > 60) { Fail("no ready sheep"); yield break; } yield return Frame(); }
            var s = Farm.State.Sheep.First(x => x.State == SheepState.ReadyNormal);
            if (!Farm.TryTake(s) || !Farm.TryLead(s) || !Farm.TryPlace()) { Fail("cannot place the sheep"); yield break; }
            for (var t = Clock; Clock - t < 0.6f;) yield return Frame();
        }

        public IEnumerator SelectTool(int slot)
        {
            yield return Press(Key.Digit1 + slot);
            if (Farm.State.SelectedTool != ToolIds.All[slot]) Fail("tool " + (slot + 1) + " was not selected");
        }

        IEnumerator StandAtTable()
        {
            player.Teleport(new Vector3(0, 0.1f, 5.85f), 0, 20);
            yield return Frames(5);
        }

        /// <summary>Время одной овцы каждым инструментом: без улучшений или со всеми.</summary>
        public IEnumerator Calibrate(bool upgraded, Action<int, float> result = null)
        {
            yield return StandAtTable();
            Farm.State.SpeedLevel = upgraded ? Farm.Balance.SpeedLevels.Count : 0;
            Farm.State.WidthLevel = upgraded ? Farm.Balance.WidthLevels.Count : 0;
            if (Farm.OnTable != null) yield return Shear(); // недостриженная овца от прошлой проверки
            for (var i = 0; i < 6 && Error == null; i++)
            {
                yield return SelectTool(i);
                yield return PutSheepOnTable();
                if (Error != null) yield break;
                yield return LookAt(new Vector3(0, 1.25f, 7.1f));
                long fleece = Farm.State.BagGrams;
                var t = Clock;
                yield return Shear();
                if (Error != null) yield break;
                if (Farm.State.BagGrams - fleece != Farm.Balance.SheepYieldGrams) Fail("tool " + (i + 1) + " gave " + (Farm.State.BagGrams - fleece));
                var seconds = Clock - t - Time.deltaTime * 3;
                result?.Invoke(i, seconds);
                Log.Add("tool" + (i + 1) + "=" + ToolIds.All[i] + " upgrades=" + (upgraded ? "max" : "none") + " sheep_s=" + Sec(seconds));
            }
        }

        /// <summary>Снимки: каждый инструмент во время среза, мотор пятой ступени, магазин.</summary>
        IEnumerator Gallery(int slot)
        {
            yield return SelectTool(slot);
            if (Farm.OnTable == null) yield return PutSheepOnTable();
            if (Error != null) yield break;
            yield return LookAt(new Vector3(0, 1.28f, 6.8f));
            button = true;
            // короткий срез по боку, чтобы кадр застал инструмент в работе
            // под быстрым инструментом шерсть кончается раньше, чем бот доведёт прицел: ждём среза до полутора секунд
            for (var t = Clock; (Clock - t < 0.55f || !shear.Cutting && Clock - t < 1.5f) && Farm.OnTable != null;) { if (shear.NextAim(out var p)) Turn(p, 25, 1); yield return Frame(); }
            if (!shear.Cutting && Farm.OnTable != null) Fail("tool " + (slot + 1) + " is not cutting");
            if (shear.MotorRunning != (slot > 0) && Farm.OnTable != null) Fail("motor state of tool " + (slot + 1));
            yield return Snap("tool_" + (slot + 1));
            button = false;
            yield return Frames(3);
            if (shear.MotorRunning) Fail("motor keeps running");
        }

        public IEnumerator Gallery()
        {
            yield return StandAtTable();
            for (var i = 0; i < 6 && Error == null; i++) yield return Gallery(i);
            yield return SelectTool(4);
            player.Teleport(new Vector3(0.3f, 0.1f, 4.6f), 60, -4);
            yield return Frames(20);
            yield return Snap("tool_5_motor");
            player.Teleport(new Vector3(5.6f, 0.05f, -3), 90, 8);
            yield return Frames(10);
            yield return Press(Key.E);
            yield return Snap("tool_shop");
            yield return CloseShop();
        }

        /// <summary>Помещение №7 целиком: войти, выбрать финал настоящими кнопками, досмотреть эпилог до титров.</summary>
        /// <param name="tour">Ещё осмотреть предметы, выйти и вернуться.</param>
        public IEnumerator EndingCycle(string id, StoryScreen story, bool tour)
        {
            IEnumerator Go(string station)
            {
                var (x, z, aim) = station == RoomIds.Terminal ? (3.3f, 1.9f, new Vector3(3.3f, -38.5f, 3.2f)) : station == RoomIds.Machine ? (0, 1.4f, new Vector3(0, -38.9f, 3))
                    : station == RoomIds.Desk ? (2.6f, -0.6f, new Vector3(4.1f, -39.2f, -0.6f)) : station == RoomIds.Switch ? (-3.4f, -0.6f, new Vector3(-4.9f, -38.55f, -0.6f)) : (0f, -2.4f, new Vector3(0, -38.9f, -3.96f));
                yield return WalkTo(x, z);
                yield return Use(aim, station);
                yield return Frames(3);
                if (station != RoomIds.Exit) Check(story.Showing == "room", station + " is open");
                yield return Snap("story_" + id + "_" + station);
            }
            IEnumerator Choose(string key)
            {
                if (Error != null) yield break;
                if (!story.OptionKeys.Contains(key)) { Fail("no option " + key); yield break; }
                yield return Click(story.OptionRect(key));
                yield return Frames(3);
            }
            IEnumerator Enter()
            {
                yield return WalkTo(9.2f, -9.5f);
                yield return WalkTo(13.2f, -9.5f);
                yield return Use(new Vector3(14.65f, 1.2f, -9.5f), RoomIds.Enter);
                yield return Frames(5);
                Check(session.Indoors && player.transform.position.y < -30, "the player is in room 7");
            }
            const string Away = "room.leave.back", Yes = "room.confirm.yes", No = "room.confirm.back";
            var (coins, fact, credited) = (Farm.State.Coins, Farm.State.FactGrams, Farm.State.CreditedGrams);
            yield return Enter();
            yield return Snap("story_room");
            if (tour)
            {
                foreach (var s in new[] { RoomIds.Machine, RoomIds.Terminal, RoomIds.Desk, RoomIds.Switch }) { yield return Go(s); Check(!story.OptionKeys.Contains("room.machine.make") && !story.OptionKeys.Contains("room.terminal.compare"), "the hidden ending is not shown"); yield return Choose(Away); }
                yield return Go(RoomIds.Exit);
                Check(!session.Indoors && player.transform.position.y > -1, "the player is back on the farm");
                yield return WalkTo(9.2f, -9.5f);
                yield return Enter();
            }
            if (id == EndingIds.Positive) { yield return Go(RoomIds.Terminal); yield return Choose("room.terminal.report"); yield return Snap("story_report"); yield return Choose("room.report.stop"); yield return Choose(No); Check(!Farm.Ended, "cancel changes nothing"); yield return Choose("room.report.stop"); }
            else if (id == EndingIds.Neutral || id == EndingIds.Negative) { yield return Go(RoomIds.Terminal); yield return Choose("room.terminal." + id); }
            else if (id == EndingIds.Stay) { yield return Go(RoomIds.Switch); yield return Choose("room.switch.stay"); }
            else
            {
                yield return Go(RoomIds.Desk); yield return Choose("room.desk.drawer"); yield return Snap("story_original"); yield return Choose("room.original.back"); yield return Choose(Away);
                yield return Go(RoomIds.Terminal); yield return Choose("room.terminal.compare"); yield return Snap("story_compare"); yield return Choose("room.compare.fix"); yield return Choose(Away);
                yield return Go(RoomIds.Machine); yield return Choose("room.machine.make");
            }
            yield return Snap("story_confirm");
            Check(!Farm.Ended, "nothing ends before the confirmation");
            yield return Choose(Yes);
            if (Error != null) yield break;
            Check(Farm.State.Ending == id && root.Meta.Endings.Contains(id), "ending " + id);
            Check(!root.Finish(EndingIds.Neutral) && Farm.State.Ending == id, "only one ending");
            for (var i = 0; i < 3 && Error == null; i++)
            {
                Check(story.Showing == "epilogue" && story.Playing == id && story.Frame == i, "epilogue frame " + (i + 1));
                yield return Frames(20);
                yield return Snap("epilogue_" + id + "_" + (i + 1));
                yield return Press(Key.Space);
            }
            Check(story.Showing == "credits", "credits");
            Check((coins, fact, credited) == (Farm.State.Coins, Farm.State.FactGrams, Farm.State.CreditedGrams), "the ending credits nothing");
            yield return Snap("credits");
            if (tour) yield return ReadCredits(story);
            Log.Add("ending=" + id + " endings=" + root.Meta.Endings.Count);
        }

        /// <summary>Прокрутить титры колесом до самого конца и убедиться, что обязательные имена и лицензии были на экране.</summary>
        IEnumerator ReadCredits(StoryScreen story)
        {
            var names = new List<string> { "DibArts", "Andrew Walsh", "CC-BY-4.0", "Changes: scaled", "Deepankar Biswas", "MIT License" };
            var started = Clock;
            while (story.CreditsLeft > 0.5f && Clock - started < 60)
            {
                scroll = -1;
                yield return Frame();
                yield return Frame();
                if (names.Contains("Deepankar Biswas") && story.CreditsShow("DibArts") && story.CreditsShow("Andrew Walsh") && story.CreditsShow("Deepankar Biswas")) yield return Snap("credits_authors");
                names.RemoveAll(story.CreditsShow);
            }
            Check(names.Count == 0, "credits do not show " + string.Join(", ", names));
            Check(story.CreditsLeft <= 0.5f && story.CreditsShow("DEALINGS IN THE FONT SOFTWARE"), "credits scroll to the very end");
            yield return Snap("credits_end");
        }

        static string Sec(float s) => s.ToString("F1", System.Globalization.CultureInfo.InvariantCulture);

        /// <summary>
        /// Три овцы: две целиком, третья до полного мешка, сдача, покупка, дострижка, ещё одна овца быстрее, вторая сдача.
        /// </summary>
        public IEnumerator FullCycle()
        {
            var start = Clock;
            float first = 0;
            for (var n = 1; n <= 2; n++)
            {
                var cycle = Clock;
                yield return Fetch(n == 1);
                var t = Clock;
                if (n == 1) yield return Snap("cycle_shear_start");
                if (n == 1) { yield return Shear(() => Farm.ShornPermille(Farm.OnTable) >= 500); yield return Snap("cycle_shear_middle"); }
                if (n == 2) { yield return Shear(() => Farm.ShornPermille(Farm.OnTable) >= 900); yield return Snap("cycle_shear_end"); }
                yield return Shear();
                if (Error != null) yield break;
                if (Farm.State.BagGrams != n * Farm.Balance.SheepYieldGrams) { Fail("bag " + Farm.State.BagGrams); yield break; }
                if (n == 1) first = Clock - t;
                Log.Add("sheep" + n + "_shear_s=" + Sec(Clock - t) + " sheep" + n + "_cycle_s=" + Sec(Clock - cycle));
            }
            yield return Fetch();
            yield return Shear();
            if (Error != null) yield break;
            var part = Farm.ShornPermille(Farm.OnTable);
            if (Farm.BagRoom != 0 || part < 450 || part > 550) { Fail("bag is not full in the middle: " + part); yield break; }
            yield return Snap("cycle_bag_full");
            yield return Deliver();
            if (Error == null && (Farm.State.BagGrams != 0 || Farm.State.Coins != 50 || Farm.State.FactGrams != 5000)) Fail("delivery: coins " + Farm.State.Coins);
            yield return Snap("cycle_delivery");
            yield return Buy(UpgradeIds.ShearSpeed);
            if (Error == null && Farm.State.SpeedLevel != 1) Fail("nothing bought");
            Log.Add("first_purchase_s=" + Sec(Clock - start) + " coins_left=" + Farm.State.Coins);
            yield return Snap("cycle_shop");
            yield return WalkTo(0, -3);
            yield return WalkTo(0, 5.85f);
            if (Error == null && Farm.ShornPermille(Farm.OnTable) != part) Fail("progress was lost");
            yield return LookAt(new Vector3(0, 1.2f, 7.1f));
            yield return Shear();
            yield return Fetch();
            var from = Clock;
            yield return Shear();
            if (Error != null) yield break;
            var fast = Clock - from;
            Log.Add("sheep4_shear_s=" + Sec(fast) + " after_purchase_ratio=" + (first / fast).ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
            if (fast >= first * 0.92f) Fail("purchase did not speed up shearing: " + first + " -> " + fast);
            yield return Deliver();
            if (Error == null && Farm.State.FactGrams != 4 * Farm.Balance.SheepYieldGrams) Fail("mass was lost: " + Farm.State.FactGrams);
            Log.Add("total_s=" + Sec(Clock - start) + " fact_g=" + Farm.State.FactGrams + " coins=" + Farm.State.Coins);
        }
    }
}
