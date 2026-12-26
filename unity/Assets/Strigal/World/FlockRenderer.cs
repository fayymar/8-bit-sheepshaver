using System.Collections.Generic;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>Дальние овцы: упрощённая модель, все одним набором экземпляров, без объектов сцены.</summary>
    public sealed class FlockRenderer : MonoBehaviour
    {
        const float RefreshSeconds = 0.25f;
        /// <summary>Предел одного вызова RenderMeshInstanced.</summary>
        const int Batch = 500;

        public Herd herd;
        [Tooltip("Туловище, голова и ноги: подмеши по материалам")] public Mesh body;
        public Material[] bodyMaterials;
        [Tooltip("Руно вокруг центра туловища")] public Mesh wool;
        [Tooltip("Руно «пушистее»")] public Mesh curly;
        public Material woolMaterial, goldMaterial;
        public float woolHeight = 0.607f;
        [Tooltip("Размер шубы, когда шерсти почти нет: чуть больше тела")] public Vector3 thinWool = new Vector3(0.84f, 0.89f, 0.95f);

        readonly List<Matrix4x4> bodies = new List<Matrix4x4>(), fleeces = new List<Matrix4x4>(), golden = new List<Matrix4x4>();
        float refreshed = float.NegativeInfinity;

        Mesh Wool => herd.root.CurlyWool ? curly : wool;
        public int Drawn => bodies.Count;
        /// <summary>Состав ближних и дальних изменился.</summary>
        public void MarkDirty() => refreshed = float.NegativeInfinity;

        void LateUpdate()
        {
            if (Time.unscaledTime - refreshed >= RefreshSeconds || herd.FarWalking) Collect();
            for (var from = 0; from < bodies.Count; from += Batch)
            {
                var n = Mathf.Min(Batch, bodies.Count - from);
                for (var i = 0; i < bodyMaterials.Length; i++) Graphics.RenderMeshInstanced(Params(bodyMaterials[i]), body, i, bodies, n, from);
            }
            for (var from = 0; from < fleeces.Count; from += Batch)
                Graphics.RenderMeshInstanced(Params(woolMaterial), Wool, 0, fleeces, Mathf.Min(Batch, fleeces.Count - from), from);
            if (golden.Count > 0) Graphics.RenderMeshInstanced(Params(goldMaterial), Wool, 0, golden);
        }

        static RenderParams Params(Material m) => new RenderParams(m)
        {
            worldBounds = new Bounds(new Vector3(-8, 0, 4), new Vector3(60, 10, 60)),
            shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On, receiveShadows = true,
        };

        void Collect()
        {
            refreshed = Time.unscaledTime;
            bodies.Clear();
            fleeces.Clear();
            golden.Clear();
            foreach (var a in herd.Agents)
            {
                if (herd.ViewOf(a) != null) continue;
                var up = Vector3.up * a.Bob;
                bodies.Add(Matrix4x4.TRS(a.Position + up, a.Rotation, Vector3.one));
                var wool = herd.root.Farm.WoolPermille(a.Record) / 1000f;
                if (wool > 0.02f) (a.Record.Golden ? golden : fleeces).Add(Matrix4x4.TRS(a.Position + up + Vector3.up * woolHeight, a.Rotation, Vector3.Lerp(thinWool, Vector3.one, wool)));
            }
        }
    }
}
