using System.Collections.Generic;
using Strigal.Core;
using Strigal.Economy;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Цех за северным забором: автостанции в два ряда, над проходом лента с овцами, над ней труба с шерстью в приёмку.
    /// Появляется с первой автостанцией, лента и труба — со своими покупками.
    /// </summary>
    public sealed class AutoHall : MonoBehaviour
    {
        const int Puffs = 24;
        const float PuffSpeed = 9;

        [Tooltip("Забор без цеха и забор вокруг него")] public GameObject fence, wideFence;
        public GameObject building, belt, pipe;
        [Tooltip("Лента: начало в загоне у калитки, верх, угол в цехе")] public Vector3 beltStart, beltTop, beltCorner;
        [Tooltip("Труба с шерстью, от дальнего конца цеха до приёмки")] public Vector3[] pipeline;
        public Mesh puff;
        public Material woolMaterial;
        readonly List<Matrix4x4> puffs = new List<Matrix4x4>();
        float flowUntil = float.NegativeInfinity;

        /// <returns>true, если что-то появилось и дороги изменились.</returns>
        public bool Show(Farm farm)
        {
            var on = farm.AutoStations > 0;
            var changed = building.activeSelf != on;
            if (changed) { building.SetActive(on); fence.SetActive(!on); wideFence.SetActive(on); }
            if (belt.activeSelf != farm.FeedPerMinute > 0) { belt.SetActive(!belt.activeSelf); changed = true; }
            if (pipe.activeSelf != farm.WoolKgPerMinute > 0) { pipe.SetActive(!pipe.activeSelf); changed = true; }
            return changed;
        }

        /// <summary>Дорога овцы от её места в загоне до ленты в цехе.</summary>
        public IEnumerable<Vector3> WayIn(Vector3 home)
        {
            yield return new Vector3(home.x, 0, PenLayout.AisleZ);
            yield return new Vector3(beltStart.x, 0, PenLayout.AisleZ);
            yield return beltStart;
            yield return beltTop;
            yield return beltCorner;
        }

        /// <summary>Место на ленте над станцией; следующие ждут позади.</summary>
        public Vector3 Above(CrewPost post, int ahead) =>
            new Vector3(Mathf.Max(beltCorner.x, post.seat.position.x - ahead * 1.1f), beltCorner.y, beltCorner.z + (post.seat.position.z > beltCorner.z ? 0.42f : -0.42f));

        public void Flow(long grams) { if (grams > 0) flowUntil = Time.time + 1.5f; }

        /// <summary>Клочья шерсти бегут по трубе, пока по ней что-то идёт.</summary>
        void LateUpdate()
        {
            if (!pipe.activeSelf || Time.time > flowUntil) return;
            var length = 0f;
            for (var i = 1; i < pipeline.Length; i++) length += Vector3.Distance(pipeline[i - 1], pipeline[i]);
            puffs.Clear();
            for (var n = 0; n < Puffs; n++)
            {
                var at = Mathf.Repeat(Time.time * PuffSpeed + n * length / Puffs, length);
                for (var i = 1; i < pipeline.Length; i++)
                {
                    var part = Vector3.Distance(pipeline[i - 1], pipeline[i]);
                    if (at > part) { at -= part; continue; }
                    puffs.Add(Matrix4x4.TRS(Vector3.Lerp(pipeline[i - 1], pipeline[i], at / part), Quaternion.Euler(n * 47, n * 81, 0), Vector3.one * 0.34f));
                    break;
                }
            }
            Graphics.RenderMeshInstanced(new RenderParams(woolMaterial) { worldBounds = new Bounds(transform.position, new Vector3(60, 12, 60)) }, puff, 0, puffs);
        }
    }
}
