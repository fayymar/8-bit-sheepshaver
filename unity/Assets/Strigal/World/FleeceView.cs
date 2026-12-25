using System.Collections.Generic;
using Strigal.Core;
using Strigal.Economy;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Шерсть одной овцы одним мешем: клок на каждый сегмент Fleece, размер по остатку шерсти.
    /// Начало координат — центр туловища. При замене модели овцы этот компонент остаётся.
    /// </summary>
    [RequireComponent(typeof(MeshFilter), typeof(MeshRenderer))]
    public sealed class FleeceView : MonoBehaviour
    {
        [Tooltip("Клок диаметра 1")] public Mesh tuft;
        Vector3[] shape, vertices;
        Mesh mesh;
        readonly int[] shown = new int[SheepRecord.WoolSegments];

        public static Vector3 ToUnity(System.Numerics.Vector3 v) => new Vector3(v.X, v.Y, v.Z);
        public static System.Numerics.Vector3 ToDomain(Vector3 v) => new System.Numerics.Vector3(v.x, v.y, v.z);

        void Awake()
        {
            shape = tuft.vertices;
            var source = tuft.triangles;
            var normals = tuft.normals;
            vertices = new Vector3[shape.Length * shown.Length];
            var triangles = new List<int>(source.Length * shown.Length);
            var allNormals = new List<Vector3>(vertices.Length);
            for (var i = 0; i < shown.Length; i++)
            {
                shown[i] = -1;
                var turn = Turn(i);
                foreach (var t in source) triangles.Add(t + i * shape.Length);
                foreach (var n in normals) allNormals.Add(turn * n);
            }
            mesh = new Mesh { name = "Fleece", vertices = vertices };
            mesh.MarkDynamic();
            mesh.SetTriangles(triangles, 0);
            mesh.SetNormals(allNormals);
            mesh.bounds = new Bounds(Vector3.zero, new Vector3(1.2f, 1.2f, 1.6f));
            GetComponent<MeshFilter>().sharedMesh = mesh;
        }

        void OnDestroy() => Destroy(mesh);

        static Quaternion Turn(int i) => Quaternion.LookRotation(ToUnity(Fleece.Normal(i)), Vector3.up) * Quaternion.Euler(0, 0, i * 67);

        /// <param name="growth">Отрастание 0…1: у растущей овцы сегменты пустые, но шерсть уже видна.</param>
        public void Show(int[] wool, float growth)
        {
            var changed = false;
            for (var i = 0; i < shown.Length; i++)
            {
                var amount = growth < 1 ? Mathf.RoundToInt(growth * 20) * 50 : wool[i];
                if (amount == shown[i]) continue;
                shown[i] = amount;
                changed = true;
                var size = amount == 0 ? 0 : Mathf.Lerp(0.09f, 0.27f, amount / 1000f);
                Vector3 centre = ToUnity(Fleece.Position(i) * 0.93f);
                var turn = Turn(i);
                for (var v = 0; v < shape.Length; v++) vertices[i * shape.Length + v] = centre + turn * (shape[v] * size);
            }
            if (changed) mesh.SetVertices(vertices);
        }
    }
}
