using System.Collections.Generic;
using Strigal.Core;
using Strigal.Economy;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>
    /// Шерсть одной овцы — шуба модели. Каждая вершина принадлежит ближайшему сегменту Fleece: пока шерсть есть,
    /// вершина снаружи, без шерсти уходит под кожу. Начало координат — центр туловища.
    /// </summary>
    [RequireComponent(typeof(MeshFilter), typeof(MeshRenderer))]
    public sealed class FleeceView : MonoBehaviour
    {
        const int Steps = 16;
        const float UnderSkin = 0.006f;

        [Tooltip("Шуба: у каждого треугольника свои вершины")] public Mesh coat;
        [Tooltip("Шуба «пушистее»: сначала вершины обычной шубы, за ними завитки")] public Mesh curly;
        [Tooltip("Куда уходит каждая вершина «пушистой» шубы под кожу")] public Mesh curlySkin;
        [Tooltip("Тело: те же вершины в том же порядке")] public Mesh skin;
        [Tooltip("Координаты правил среза: туловище модели, растянутое до Fleece.Radii")] public Transform rules;

        /// <summary>Общая для всех овец разметка шубы.</summary>
        sealed class Layout
        {
            public Vector3[] Outer, Hidden, Normals;
            public int[] Segment;
            /// <summary>Треугольники, которых касается сегмент.</summary>
            public int[][] Faces;
        }
        static readonly Dictionary<Mesh, Layout> layouts = new Dictionary<Mesh, Layout>();
        Layout layout;

        Vector3[] vertices, normals;
        Mesh mesh;
        readonly int[] shown = new int[SheepRecord.WoolSegments];
        readonly bool[] moved = new bool[SheepRecord.WoolSegments];

        public static Vector3 ToUnity(System.Numerics.Vector3 v) => new Vector3(v.X, v.Y, v.Z);
        public static System.Numerics.Vector3 ToDomain(Vector3 v) => new System.Numerics.Vector3(v.x, v.y, v.z);

        /// <summary>Сегмент, которому принадлежит точка шубы в координатах правил: по направлению из центра туловища.</summary>
        public static int SegmentAt(Vector3 rulePoint)
        {
            Vector3 Unit(Vector3 p) => new Vector3(p.x / Fleece.Radii.X, p.y / Fleece.Radii.Y, p.z / Fleece.Radii.Z).normalized;
            var to = Unit(rulePoint);
            int best = 0;
            var close = -2f;
            for (var i = 0; i < SheepRecord.WoolSegments; i++)
            {
                var d = Vector3.Dot(to, Unit(ToUnity(Fleece.Position(i))));
                if (d > close) { close = d; best = i; }
            }
            return best;
        }

        /// <summary>Участки среза всегда берутся по обычной шубе, поэтому у обоих видов они одни и те же.</summary>
        Layout Lay(Mesh look, Mesh under)
        {
            Vector3[] plain = coat.vertices, outer = look.vertices, inner = under.vertices, flat = look.normals, skinNormals = skin.normals;
            var l = new Layout { Outer = outer, Hidden = new Vector3[outer.Length], Normals = flat, Segment = new int[outer.Length], Faces = new int[SheepRecord.WoolSegments][] };
            var known = new Dictionary<Vector3, int>();
            var faces = new HashSet<int>[l.Faces.Length];
            for (var i = 0; i < faces.Length; i++) faces[i] = new HashSet<int>();
            for (var i = 0; i < outer.Length; i++)
            {
                var into = inner[i] - outer[i];
                l.Hidden[i] = inner[i] + (into.sqrMagnitude > 1e-10f ? into.normalized * Mathf.Min(UnderSkin, into.magnitude * 0.4f) : i < plain.Length ? -skinNormals[i] * UnderSkin : Vector3.zero);
                var at = i < plain.Length ? plain[i] : inner[i];
                if (!known.TryGetValue(at, out var s)) known.Add(at, s = SegmentAt(rules.InverseTransformPoint(transform.TransformPoint(at))));
                l.Segment[i] = s;
                faces[s].Add(i / 3);
            }
            for (var i = 0; i < faces.Length; i++) { l.Faces[i] = new int[faces[i].Count]; faces[i].CopyTo(l.Faces[i]); }
            return l;
        }

        void Awake()
        {
            mesh = Instantiate(coat);
            mesh.name = "Fleece";
            mesh.MarkDynamic();
            GetComponent<MeshFilter>().sharedMesh = mesh;
            Wear(false);
        }

        public bool Curly { get; private set; }

        /// <summary>Обычная шуба или «пушистее». Это только вид: шерсть на участках не меняется.</summary>
        public void Wear(bool curlyLook)
        {
            if (layout != null && Curly == curlyLook) return;
            Curly = curlyLook;
            var look = curlyLook ? curly : coat;
            if (!layouts.TryGetValue(look, out layout)) layouts.Add(look, layout = Lay(look, curlyLook ? curlySkin : skin));
            vertices = (Vector3[])layout.Outer.Clone();
            normals = (Vector3[])layout.Normals.Clone();
            for (var i = 0; i < shown.Length; i++) shown[i] = Steps;
            mesh.Clear();
            mesh.SetVertices(vertices);
            mesh.SetNormals(normals);
            mesh.SetTriangles(look.triangles, 0);
        }

        void OnDestroy() => Destroy(mesh);

        /// <summary>Сколько сейчас торчит шерсти на сегменте, 0…1.</summary>
        public float Shown(int segment) => shown[segment] / (float)Steps;

        /// <param name="growth">Отрастание 0…1: у растущей овцы сегменты пустые, но шерсть уже видна.</param>
        public void Show(int[] wool, float growth)
        {
            var changed = false;
            for (var s = 0; s < shown.Length; s++)
            {
                // остаток виден до последнего грамма, полная шерсть — только нетронутая
                var amount = growth < 1 ? Mathf.FloorToInt(growth * Steps) : wool[s] <= 0 ? 0 : Mathf.Max(1, wool[s] * Steps / 1000);
                if (amount == shown[s]) continue;
                shown[s] = amount;
                changed = moved[s] = true;
            }
            if (!changed) return;
            for (var s = 0; s < moved.Length; s++)
            {
                if (!moved[s]) continue;
                moved[s] = false;
                foreach (var f in layout.Faces[s]) Place(f * 3);
            }
            for (var i = 0; i < vertices.Length; i += 3) normals[i] = normals[i + 1] = normals[i + 2] = Vector3.Cross(vertices[i + 1] - vertices[i], vertices[i + 2] - vertices[i]).normalized;
            mesh.SetVertices(vertices);
            mesh.SetNormals(normals);
        }

        /// <summary>Треугольник шубы. Голый стягивается в точку: в складках у хвоста он иначе торчал бы сквозь кожу.</summary>
        void Place(int first)
        {
            var bare = true;
            for (var i = first; i < first + 3; i++) bare &= shown[layout.Segment[i]] == 0;
            for (var i = first; i < first + 3; i++)
            {
                var amount = shown[layout.Segment[i]];
                vertices[i] = bare ? layout.Hidden[first] : Vector3.LerpUnclamped(layout.Hidden[i], layout.Outer[i], amount == 0 ? 0 : 0.3f + 0.7f * amount / Steps);
            }
        }

        /// <summary>
        /// Луч взгляда в координатах правил. «Вправо» берётся поперёк уже растянутого луча: игрок голову не наклоняет,
        /// а перенесённый вектор стоял бы к лучу косо и перекашивал зону среза.
        /// </summary>
        public (System.Numerics.Vector3 Origin, System.Numerics.Vector3 Direction, System.Numerics.Vector3 Right) Ray(Transform eye)
        {
            var forward = rules.InverseTransformVector(eye.forward).normalized;
            return (ToDomain(rules.InverseTransformPoint(eye.position)), ToDomain(forward), ToDomain(Vector3.Cross(Vector3.up, forward).normalized));
        }

        /// <summary>Расстояние вдоль взгляда: правила меряют его в своих растянутых координатах.</summary>
        public float Metres(Transform eye, float ruleDistance) => ruleDistance / rules.InverseTransformVector(eye.forward).magnitude;
    }
}
