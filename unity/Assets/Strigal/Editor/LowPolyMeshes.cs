using System.Collections.Generic;
using UnityEngine;

namespace Strigal.EditorTools
{
    /// <summary>Простые гранёные меши для graybox: у каждого треугольника своя нормаль.</summary>
    static class LowPolyMeshes
    {
        /// <summary>Конус радиуса 1 и высоты 1, основание в нуле.</summary>
        public static Mesh Cone(int sides)
        {
            var t = new List<Vector3>();
            for (var i = 0; i < sides; i++)
            {
                Vector3 a = Ring(i, sides), b = Ring(i + 1, sides);
                t.AddRange(new[] { a, Vector3.up, b, a, b, Vector3.zero });
            }
            return Build("Cone", t);
        }

        static Vector3 Ring(int i, int sides)
        {
            var a = Mathf.PI * 2 * (i % sides) / sides;
            return new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a));
        }

        /// <summary>Гранёный шар диаметра 1 (икосаэдр с одним делением), слегка неровный.</summary>
        public static Mesh Blob(float roughness)
        {
            var p = (1 + Mathf.Sqrt(5)) / 2;
            var v = new[]
            {
                new Vector3(-1, p, 0), new Vector3(1, p, 0), new Vector3(-1, -p, 0), new Vector3(1, -p, 0),
                new Vector3(0, -1, p), new Vector3(0, 1, p), new Vector3(0, -1, -p), new Vector3(0, 1, -p),
                new Vector3(p, 0, -1), new Vector3(p, 0, 1), new Vector3(-p, 0, -1), new Vector3(-p, 0, 1),
            };
            int[] f = { 0,11,5, 0,5,1, 0,1,7, 0,7,10, 0,10,11, 1,5,9, 5,11,4, 11,10,2, 10,7,6, 7,1,8, 3,9,4, 3,4,2, 3,2,6, 3,6,8, 3,8,9, 4,9,5, 2,4,11, 6,2,10, 8,6,7, 9,8,1 };
            Vector3 Push(Vector3 n)
            {
                n.Normalize();
                var noise = Mathf.Sin(n.x * 7.1f + n.y * 3.7f) * Mathf.Cos(n.z * 6.3f + n.x * 2.9f);
                return n * (0.5f + roughness * noise);
            }
            var t = new List<Vector3>();
            for (var i = 0; i < f.Length; i += 3)
            {
                Vector3 a = v[f[i]], b = v[f[i + 1]], c = v[f[i + 2]];
                Vector3 ab = a + b, bc = b + c, ca = c + a;
                a *= 2; b *= 2; c *= 2;
                foreach (var q in new[] { a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca }) t.Add(Push(q));
            }
            return Build("Blob", t);
        }

        /// <summary>Гранёный клок диаметра 1 для дальних овец: 8 треугольников вместо 80.</summary>
        public static Mesh Octahedron()
        {
            var t = new List<Vector3>();
            foreach (var x in new[] { -0.5f, 0.5f }) foreach (var y in new[] { -0.5f, 0.5f }) foreach (var z in new[] { -0.5f, 0.5f })
            {
                Vector3 a = new Vector3(x, 0, 0), b = new Vector3(0, y, 0), c = new Vector3(0, 0, z);
                t.AddRange(x * y * z > 0 ? new[] { a, b, c } : new[] { a, c, b });
            }
            return Build("Octahedron", t);
        }

        /// <summary>Двадцатигранник диаметра 1.</summary>
        public static Mesh Icosahedron()
        {
            var g = (1 + Mathf.Sqrt(5)) / 2;
            var p = new List<Vector3>();
            foreach (var x in new[] { -1f, 1f }) foreach (var y in new[] { -g, g }) { p.Add(new Vector3(0, x, y)); p.Add(new Vector3(x, y, 0)); p.Add(new Vector3(y, 0, x)); }
            var t = new List<Vector3>();
            for (var i = 0; i < 12; i++) for (var j = i + 1; j < 12; j++) for (var k = j + 1; k < 12; k++)
            {
                Vector3 a = p[i], b = p[j], c = p[k];
                if (Vector3.Distance(a, b) > 2.1f || Vector3.Distance(b, c) > 2.1f || Vector3.Distance(c, a) > 2.1f) continue;
                t.AddRange(Vector3.Dot(Vector3.Cross(b - a, c - a), a + b + c) > 0 ? new[] { a, b, c } : new[] { a, c, b });
            }
            var half = 0.5f / p[0].magnitude;
            return Build("Icosahedron", t.ConvertAll(q => q * half));
        }

        static Mesh Build(string name, List<Vector3> triangles)
        {
            var index = new int[triangles.Count];
            for (var i = 0; i < index.Length; i++) index[i] = i;
            var mesh = new Mesh { name = name, vertices = triangles.ToArray(), triangles = index };
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }
    }
}
