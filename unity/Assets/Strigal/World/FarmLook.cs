using System;
using System.Collections.Generic;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Шесть видов фермы, по одному на каждый план. Вид целиком выводится из прогресса и покупок и сам ничего не хранит,
    /// поэтому после загрузки он такой же, как был, а на овец и шерсть смена вида не влияет.
    /// </summary>
    [DefaultExecutionOrder(3)]
    public sealed class FarmLook : MonoBehaviour
    {
        public const int Stages = 6;
        const float CheckSeconds = 0.25f, Clearance = 0.75f;

        [Serializable] public sealed class Piece
        {
            public GameObject thing;
            [Tooltip("Виден с этого вида фермы по этот включительно, 0…5")] public int from, to = Stages - 1;
            [Tooltip("И только когда куплен этот уровень; пусто — покупка не нужна")] public string upgrade = "";
            public int level;
        }

        public GameRoot root;
        public Routes routes;
        public PlayerController player;
        public List<Piece> pieces = new List<Piece>();
        public Renderer ground;
        public Material[] grounds;
        readonly List<Collider> waiting = new List<Collider>();
        float next;

        public int Stage { get; private set; } = -1;
        public static int StageFor(long plansCompleted) => (int)Math.Max(0, Math.Min(Stages - 1, plansCompleted));

        public static bool Shown(Piece p, int stage, Shop shop) => stage >= p.from && stage <= p.to && (p.upgrade == "" || shop.Level(p.upgrade) >= p.level);

        void Start() => Apply();
        void Update()
        {
            for (var i = waiting.Count - 1; i >= 0; i--)
                if (!Touches(waiting[i])) { waiting[i].isTrigger = false; waiting.RemoveAt(i); routes.Changed(); }
            if (Time.time < next) return;
            next = Time.time + CheckSeconds;
            Apply();
        }

        void Apply()
        {
            var farm = root.Farm;
            var stage = StageFor(farm.State.PlansCompleted);
            if (stage != Stage) { Stage = stage; ground.sharedMaterial = grounds[stage]; }
            var changed = false;
            foreach (var p in pieces)
            {
                var on = Shown(p, stage, farm.Shop);
                if (p.thing.activeSelf == on) continue;
                p.thing.SetActive(on);
                changed = true;
                if (!on) continue;
                // новая постройка не должна зажать игрока: она станет твёрдой, когда он отойдёт
                foreach (var c in p.thing.GetComponentsInChildren<Collider>())
                    if (!c.isTrigger && Touches(c)) { c.isTrigger = true; waiting.Add(c); }
            }
            if (changed) { Physics.SyncTransforms(); routes.Changed(); }
        }

        bool Touches(Collider c) => c.gameObject.activeInHierarchy && c.bounds.SqrDistance(player.transform.position + Vector3.up * 0.9f) < Clearance * Clearance;
    }
}
