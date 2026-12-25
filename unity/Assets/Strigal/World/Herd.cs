using System.Linq;
using Strigal.Core;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>Связывает логических овец со сценой и ведёт игровое время. В паузе ферма стоит.</summary>
    [DefaultExecutionOrder(5)]
    public sealed class Herd : MonoBehaviour
    {
        public GameRoot root;
        public PlaySession session;
        public PlayerController player;
        public ShearingTable table;
        public SheepActor[] actors;
        [Tooltip("Внутренность загона")] public Bounds pen;
        [Tooltip("Путь со стола в загон, дальше овца идёт на своё место")] public Vector3[] wayFromTable;
        double ms;

        public bool InPen(Vector3 p) => p.x > pen.min.x && p.x < pen.max.x && p.z > pen.min.z && p.z < pen.max.z;
        public bool AnyWalkingNear(Vector3 p, float distance) =>
            actors.Any(a => a.IsWalking && new Vector2(a.transform.position.x - p.x, a.transform.position.z - p.z).magnitude < distance);
        public SheepActor Of(SheepRecord s) => s == null ? null : actors.First(a => a.Record == s);

        void Awake()
        {
            for (var i = 0; i < actors.Length; i++) actors[i].Bind(root.Data.Sheep[i]);
            session.Changed += OnSessionChanged;
        }
        void OnDestroy() => session.Changed -= OnSessionChanged;
        void OnSessionChanged() { if (session.State == PlayState.Paused && session.Started) root.Save(); }

        void Update()
        {
            if (session.State != PlayState.Playing) return;
            var dt = Mathf.Min(Time.deltaTime, 0.25f);
            ms += dt * 1000.0;
            var whole = (long)ms;
            ms -= whole;
            var ready = root.Farm.Count(SheepState.ReadyNormal);
            root.Farm.Tick(whole);
            if (root.Farm.Count(SheepState.ReadyNormal) != ready) root.SaveSoon();

            if (session.Release.WasPressedThisFrame() && root.Farm.Led is SheepRecord led && root.Farm.TryRelease(led))
            {
                root.Bus.Publish(new Notice("sheep.released"));
                root.Save();
            }
            foreach (var a in actors) a.Step(dt);
        }
    }
}
