using Strigal.Core;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Мотор пятой ступени на столбе и гибкий шланг к рукояти. Мотор стоит на столбе, а не на столе, поэтому поворот стола шланг не трогает.
    /// Игрок отошёл — шланг отсоединён.
    /// </summary>
    [DefaultExecutionOrder(20)]
    [RequireComponent(typeof(MeshFilter), typeof(MeshRenderer))]
    public sealed class DriveHose : MonoBehaviour
    {
        const int Segments = 22, Sides = 7;
        const float Radius = 0.013f, Reach = 3.6f;

        public GameRoot root;
        public GameObject motor;
        public Transform motorPort;
        public ToolView tool;
        readonly Vector3[] vertices = new Vector3[(Segments + 1) * Sides];
        Mesh mesh;
        MeshRenderer view;

        public bool Connected => view.enabled;

        void Awake()
        {
            view = GetComponent<MeshRenderer>();
            var triangles = new int[Segments * Sides * 6];
            for (int s = 0, t = 0; s < Segments; s++)
                for (var i = 0; i < Sides; i++)
                {
                    int a = s * Sides + i, b = s * Sides + (i + 1) % Sides;
                    foreach (var v in new[] { a, a + Sides, b, b, a + Sides, b + Sides }) triangles[t++] = v;
                }
            mesh = new Mesh { name = "Hose", vertices = vertices, triangles = triangles };
            mesh.MarkDynamic();
            GetComponent<MeshFilter>().sharedMesh = mesh;
        }
        void OnDestroy() => Destroy(mesh);

        void LateUpdate()
        {
            motor.SetActive(root.Data.Tools.Contains(ToolIds.Industrial));
            Vector3 a = motorPort.position, d = tool.hosePort.position;
            view.enabled = motor.activeSelf && tool.gameObject.activeInHierarchy && Vector3.Distance(a, d) < Reach;
            if (!view.enabled) return;
            Vector3 b = a + Vector3.down * 0.7f, c = d - tool.hosePort.forward * 0.5f + Vector3.down * 0.12f;
            var n = Vector3.right;
            for (var s = 0; s <= Segments; s++)
            {
                float t = s / (float)Segments, u = 1 - t;
                var p = u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
                var along = (3 * u * u * (b - a) + 6 * u * t * (c - b) + 3 * t * t * (d - c)).normalized;
                n = Vector3.ProjectOnPlane(n, along).normalized;
                var side = Vector3.Cross(along, n);
                // рёбра гибкой оболочки
                var r = Radius * (s % 2 == 0 ? 1.12f : 0.95f);
                for (var i = 0; i < Sides; i++)
                {
                    var angle = 2 * Mathf.PI * i / Sides;
                    vertices[s * Sides + i] = transform.InverseTransformPoint(p + (n * Mathf.Cos(angle) + side * Mathf.Sin(angle)) * r);
                }
            }
            mesh.vertices = vertices;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
        }
    }
}
