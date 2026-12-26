using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;

namespace Strigal.EditorTools
{
    /// <summary>
    /// SHEEP-01: шерсть в модели одна цельная «шуба», тела под ней нет. Тело — та же шуба, утопленная внутрь:
    /// остриженная овца остаётся той же овцой. Морда, уши, хвост и ноги берутся как есть.
    /// </summary>
    static class SheepMeshes
    {
        public const string Model = "Assets/Strigal/Art/SHEEP-01/SHEEP-01.fbx";
        /// <summary>Полуоси туловища модели (convert.py, строка TRUNK) и высота его центра над копытами.</summary>
        public static readonly Vector3 Trunk = new Vector3(0.218f, 0.306f, 0.577f);
        public const float CentreHeight = 0.607f;
        public static readonly string[] Legs = { "leg_front_R", "leg_front_L", "leg_back_R", "leg_back_L" };

        public sealed class Part { public Mesh Mesh; public string[] Materials; public Vector3 Pivot; }

        /// <summary>Настройка импорта общая для всех чужих моделей.</summary>
        public static GameObject Import(string path)
        {
            var importer = (ModelImporter)AssetImporter.GetAtPath(path);
            importer.bakeAxisConversion = true;
            importer.importAnimation = importer.importCameras = importer.importLights = false;
            importer.isReadable = true;
            importer.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<GameObject>(path);
        }

        /// <summary>Часть модели головой к +Z, вершины относительно оси части; у каждого треугольника своя нормаль.</summary>
        public static Part Take(GameObject model, string name)
        {
            var f = model.GetComponentsInChildren<MeshFilter>().Single(x => x.name == name);
            var face = Facing(model);
            var pivot = face * f.transform.position;
            var at = Matrix4x4.Rotate(face) * f.transform.localToWorldMatrix;
            var source = f.sharedMesh;
            var points = source.vertices.Select(v => at.MultiplyPoint3x4(v) - pivot).ToArray();
            var lists = Enumerable.Range(0, source.subMeshCount).Select(i => source.GetTriangles(i).Select(t => points[t]).ToList()).ToArray();
            return new Part { Mesh = Flat(name, lists), Materials = f.GetComponent<MeshRenderer>().sharedMaterials.Select(m => m.name).ToArray(), Pivot = pivot };
        }

        /// <summary>Импорт FBX разворачивает модель лицом назад: нос должен смотреть в +Z.</summary>
        static Quaternion Facing(GameObject model) => model.GetComponentsInChildren<MeshRenderer>().Single(x => x.name == "head").bounds.center.z > model.GetComponentsInChildren<MeshRenderer>().Single(x => x.name == "coat").bounds.center.z ? Quaternion.identity : Quaternion.Euler(0, 180, 0);

        public static Mesh Flat(string name, params List<Vector3>[] submeshes)
        {
            var mesh = new Mesh { name = name, vertices = submeshes.SelectMany(x => x).ToArray(), subMeshCount = submeshes.Length };
            var from = 0;
            for (var i = 0; i < submeshes.Length; i++) { mesh.SetTriangles(Enumerable.Range(from, submeshes[i].Count).ToArray(), i); from += submeshes[i].Count; }
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        /// <summary>Каждый треугольник на четыре. Форма та же, но край среза ложится точнее.</summary>
        public static Mesh Split(Mesh flat)
        {
            var v = flat.vertices;
            var t = new List<Vector3>(v.Length * 4);
            for (var i = 0; i < v.Length; i += 3)
            {
                Vector3 a = v[i], b = v[i + 1], c = v[i + 2], ab = (a + b) / 2, bc = (b + c) / 2, ca = (c + a) / 2;
                t.AddRange(new[] { a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca });
            }
            return Flat(flat.name, t);
        }

        /// <summary>Внутри ли точка шубы. Шуба у шеи и ног открыта, поэтому считается телесный угол, а не пересечения луча.</summary>
        public static bool Inside(Vector3[] flat, Vector3 p)
        {
            var sum = 0.0;
            for (var i = 0; i < flat.Length; i += 3)
            {
                Vector3 a = flat[i] - p, b = flat[i + 1] - p, c = flat[i + 2] - p;
                float x = a.magnitude, y = b.magnitude, z = c.magnitude;
                sum += 2 * Math.Atan2(Vector3.Dot(a, Vector3.Cross(b, c)), x * y * z + Vector3.Dot(a, b) * z + Vector3.Dot(b, c) * x + Vector3.Dot(c, a) * y);
            }
            return Math.Abs(sum) > 2 * Math.PI;
        }

        /// <summary>
        /// Шуба «пушистее»: та же шуба чуть толще и сверху завитки. Первые вершины — обычная шуба в том же порядке, дальше завитки;
        /// под кожей каждый завиток сходится в одну точку, по ней же он приписан к участку среза. Правила среза прежние.
        /// У морды и у краёв штанин завитки мельче, чтобы не закрыть глаза и ноги.
        /// </summary>
        public static (Mesh Outer, Mesh Inner) Curly(Mesh coat, Mesh skin, string name, float spacing, float radius, bool simple)
        {
            Vector3[] v = coat.vertices, n = coat.normals, inner = skin.vertices;
            var smooth = new Dictionary<Vector3Int, Vector3>();
            Vector3Int Key(Vector3 p) => Vector3Int.RoundToInt(p * 10000);
            for (var i = 0; i < v.Length; i++) { smooth.TryGetValue(Key(v[i]), out var sum); smooth[Key(v[i])] = sum + n[i]; }
            float Open(Vector3 p) => Mathf.Lerp(1, 0.15f, Mathf.InverseLerp(0.42f, 0.56f, p.z)) * Mathf.Lerp(1, 0.3f, Mathf.InverseLerp(-0.22f, -0.35f, p.y));
            var outer = v.Select(p => p + smooth[Key(p)].normalized * (0.018f * Open(p))).ToList();
            var hidden = inner.ToList();
            var ball = (simple ? LowPolyMeshes.Octahedron() : LowPolyMeshes.Icosahedron()).vertices;
            var random = new System.Random(45);
            var anchors = new List<Vector3>();
            // точки по всей шубе с вероятностью по площади, не ближе spacing друг к другу
            var area = new float[v.Length / 3];
            var total = 0f;
            for (var i = 0; i < area.Length; i++) area[i] = total += Vector3.Cross(v[i * 3 + 1] - v[i * 3], v[i * 3 + 2] - v[i * 3]).magnitude;
            for (var tries = 0; tries < 9000; tries++)
            {
                var f = Array.BinarySearch(area, (float)random.NextDouble() * total);
                f = Mathf.Min(f < 0 ? ~f : f, area.Length - 1) * 3;
                float a = (float)random.NextDouble(), b = (float)random.NextDouble();
                if (a + b > 1) { a = 1 - a; b = 1 - b; }
                Vector3 On(Vector3[] m) => m[f] + (m[f + 1] - m[f]) * a + (m[f + 2] - m[f]) * b;
                var p = On(v);
                var open = Open(p);
                if (open < 0.2f || anchors.Any(q => (q - p).sqrMagnitude < spacing * spacing * open * open)) continue;
                anchors.Add(p);
                var turn = Quaternion.LookRotation(n[f]) * Quaternion.Euler(0, 0, (float)random.NextDouble() * 360);
                var size = 2 * radius * open * (0.85f + 0.3f * (float)random.NextDouble());
                var under = On(inner) - n[f] * 0.004f;
                foreach (var x in ball)
                {
                    outer.Add(p + n[f] * (0.012f * open) + turn * Vector3.Scale(x, new Vector3(size, size, size * 0.8f)));
                    hidden.Add(under);
                }
            }
            Debug.Log("CURLY " + name + " curls=" + anchors.Count + " vertices=" + outer.Count);
            return (Flat(name, outer), Flat(name + "_skin", hidden));
        }

        /// <summary>Тело под шубой: те же вершины в том же порядке, сдвинутые внутрь. У морды, у краёв штанин и на хвосте шуба тоньше.</summary>
        public static Mesh Skin(Mesh coat, string name)
        {
            var v = coat.vertices;
            var n = coat.normals;
            var smooth = new Dictionary<Vector3Int, Vector3>();
            Vector3Int Key(Vector3 p) => Vector3Int.RoundToInt(p * 10000);
            for (var i = 0; i < v.Length; i++) { smooth.TryGetValue(Key(v[i]), out var sum); smooth[Key(v[i])] = sum + n[i]; }
            // толщина шубы насквозь: тонкий хвост нельзя утопить глубже, чем он есть
            float Through(Vector3 from, Vector3 dir)
            {
                var near = 1f;
                for (var i = 0; i < v.Length; i += 3)
                {
                    Vector3 e1 = v[i + 1] - v[i], e2 = v[i + 2] - v[i], h = Vector3.Cross(dir, e2), s = from - v[i], q = Vector3.Cross(s, e1);
                    var det = Vector3.Dot(e1, h);
                    if (Mathf.Abs(det) < 1e-9f) continue;
                    float a = Vector3.Dot(s, h) / det, b = Vector3.Dot(dir, q) / det, t = Vector3.Dot(e2, q) / det;
                    if (a >= 0 && b >= 0 && a + b <= 1 && t > 0.002f && t < near) near = t;
                }
                return near;
            }
            var done = new Dictionary<Vector3Int, Vector3>();
            var inner = v.Select(p =>
            {
                if (done.TryGetValue(Key(p), out var ready)) return ready;
                var depth = 0.045f;
                if (p.y > 0.15f) depth = Mathf.Min(depth, Mathf.Lerp(0.045f, 0.010f, Mathf.InverseLerp(0.40f, 0.58f, p.z)));
                depth = Mathf.Min(depth, Mathf.Lerp(0.045f, 0.016f, Mathf.InverseLerp(-0.22f, -0.35f, p.y)));
                var into = -smooth[Key(p)].normalized;
                depth = Mathf.Max(0.002f, Mathf.Min(depth, 0.3f * Through(p, into)));
                // край штанины не поднимается, иначе между ней и голенью видна щель
                into.y *= 1 - Mathf.InverseLerp(-0.27f, -0.35f, p.y);
                // в складках у хвоста средняя нормаль врёт: вершина, вышедшая наружу, остаётся почти на месте
                var open = p.y < -0.30f || p.z > 0.40f; // у краёв шубы «внутри» не определено
                while (!open && depth > 0.0005f && !Inside(v, p + into * depth)) depth /= 2;
                return done[Key(p)] = p + into * depth;
            }).ToList();
            return Flat(name, inner);
        }
    }
}
