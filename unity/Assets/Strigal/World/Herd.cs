using System.Collections.Generic;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Связывает логических овец со сценой и ведёт игровое время. В паузе ферма стоит.
    /// Подробных овец не больше MaxNear: ближайшие к игроку, та, что на столе, и та, что на поводке. Остальных рисует FlockRenderer.
    /// </summary>
    [DefaultExecutionOrder(5)]
    public sealed class Herd : MonoBehaviour
    {
        public const int MaxNear = 24;
        const float SortSeconds = 0.15f;

        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        public ShearingTable table;
        public ShearingTable goldTable;
        public Dog dog;
        public CrewManager crew;
        [Tooltip("Выключенный образец подробной овцы")] public SheepActor template;
        public FlockRenderer far;
        [Tooltip("Ограды по размерам PenLayout.Sizes")] public GameObject[] pens;

        readonly List<SheepAgent> agents = new List<SheepAgent>();
        readonly Dictionary<SheepRecord, SheepAgent> byRecord = new Dictionary<SheepRecord, SheepAgent>();
        readonly List<SheepActor> pool = new List<SheepActor>();
        readonly Dictionary<SheepAgent, SheepActor> views = new Dictionary<SheepAgent, SheepActor>();
        readonly List<(float rank, SheepAgent agent)> order = new List<(float, SheepAgent)>();
        readonly HashSet<SheepAgent> wanted = new HashSet<SheepAgent>();
        double ms;
        float sorted = float.NegativeInfinity;
        int penIndex = -1;

        public IReadOnlyList<SheepAgent> Agents => agents;
        /// <summary>Внутренность загона.</summary>
        public Bounds Pen { get; private set; }
        /// <summary>Кто-то из дальних идёт: их надо перерисовывать каждый кадр.</summary>
        public bool FarWalking { get; private set; }
        public int NearCount => views.Count;

        public bool InPen(Vector3 p) => p.x > Pen.min.x && p.x < Pen.max.x && p.z > Pen.min.z && p.z < Pen.max.z;
        public bool AnyWalkingNear(Vector3 p, float distance)
        {
            foreach (var a in agents) if (a.IsWalking && SheepAgent.Flat(a.Position, p) < distance) return true;
            if (crew.AnyMovingNear(p, distance)) return true;
            return dog.IsMoving && SheepAgent.Flat(dog.transform.position, p) < distance;
        }
        public ISheepPlace PlaceOf(string station) => station == StationIds.GoldTable ? goldTable : CrewIds.IsStation(station) ? crew.PostOf(station) : (ISheepPlace)table;
        /// <summary>За кем идёт овца.</summary>
        public Vector3 LeaderOf(SheepRecord s) => s.Owner == Farm.DogOwner ? dog.transform.position : CrewIds.IsWorker(s.Owner) ? crew.PositionOf(s.Owner) : player.transform.position;
        public SheepAgent Of(SheepRecord s) => s == null ? null : byRecord[s];
        public SheepActor ViewOf(SheepAgent a) => a != null && views.TryGetValue(a, out var v) ? v : null;

        void Awake()
        {
            template.gameObject.SetActive(false);
            Sync();
            Sort();
            session.Changed += OnSessionChanged;
        }
        void OnDestroy() => session.Changed -= OnSessionChanged;
        void OnSessionChanged() { if (session.State == PlayState.Paused && session.Started) root.Save(); }

        /// <summary>Купленные овцы и ограда по размеру.</summary>
        void Sync()
        {
            var sheep = root.Data.Sheep;
            while (agents.Count < sheep.Count)
            {
                var i = agents.Count;
                var at = PenLayout.Places[i];
                // вразнобой, но одинаково при каждом запуске
                var yaw = (i % 2 == 0 ? 90 : -90) + Mathf.Sin(i * 12.9f) * 40;
                var agent = new SheepAgent(sheep[i], this, new Vector3(at.X + Mathf.Sin(i * 7.7f) * 0.08f, 0, at.Z + Mathf.Sin(i * 5.1f) * 0.08f), yaw);
                agents.Add(agent);
                byRecord.Add(sheep[i], agent);
                sorted = float.NegativeInfinity;
            }
            var index = PenLayout.IndexFor(root.Farm.PenCapacity);
            if (index == penIndex) return;
            penIndex = index;
            for (var i = 0; i < pens.Length; i++) pens[i].SetActive(i == index);
            var size = PenLayout.Sizes[index];
            Pen = new Bounds(new Vector3(PenLayout.GateX - size.Width / 2, 0, PenLayout.AisleZ), new Vector3(size.Width - 0.3f, 4, size.Half * 2 - 0.3f));
        }

        void Update()
        {
            Sync();
            if (session.FarmRuns) Step(Mathf.Min(Time.deltaTime, 0.25f));
            if (Time.time - sorted >= SortSeconds) Sort();
            foreach (var v in views.Values) v.Refresh();
        }

        void Step(float dt)
        {
            ms += dt * 1000.0;
            var whole = (long)ms;
            ms -= whole;
            if (crew.Machines(whole) | root.Farm.Tick(whole) > 0) root.SaveSoon();

            if (session.Release.WasPressedThisFrame() && root.Farm.Led is SheepRecord led && root.Farm.TryRelease(led))
            {
                root.Bus.Publish(new Notice("sheep.released"));
                root.Save();
            }
            FarWalking = false;
            foreach (var a in agents)
            {
                a.Step(dt);
                if (a.IsWalking && !views.ContainsKey(a)) FarWalking = true;
            }
        }

        /// <summary>Кого показывать подробно. Уже показанные держатся чуть дольше, чтобы вид не мигал на границе.</summary>
        void Sort()
        {
            sorted = Time.time;
            var eye = player.transform.position;
            order.Clear();
            foreach (var a in agents)
            {
                var busy = a.Record.Owner != "" && !CrewIds.IsCrew(a.Record.Owner);
                order.Add((busy ? -1 : SheepAgent.Flat(a.Position, eye) * (views.ContainsKey(a) ? 0.85f : 1), a));
            }
            order.Sort((x, y) => x.rank.CompareTo(y.rank));
            wanted.Clear();
            for (var i = 0; i < order.Count && i < MaxNear; i++) wanted.Add(order[i].agent);
            var changed = false;
            foreach (var v in pool)
                if (v.Agent != null && !wanted.Contains(v.Agent)) { views.Remove(v.Agent); v.Bind(null); changed = true; }
            foreach (var a in wanted)
            {
                if (views.ContainsKey(a)) continue;
                var v = pool.Find(x => x.Agent == null);
                if (v == null) pool.Add(v = Instantiate(template, template.transform.parent));
                views.Add(a, v);
                v.Bind(a);
                changed = true;
            }
            if (changed) far.MarkDirty();
        }
    }
}
