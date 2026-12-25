using System;
using System.Collections.Generic;
using System.Numerics;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>
    /// Руно: сегменты на эллипсоиде туловища. Координаты овцы: X вбок, Y вверх, Z к голове, начало в центре туловища, метры.
    /// Живот и торцы у головы и хвоста без шерсти.
    /// </summary>
    public static class Fleece
    {
        public const int Columns = 10, Rings = 7;
        public static readonly Vector3 Radii = new Vector3(0.36f, 0.34f, 0.525f);
        static readonly Vector3[] positions = new Vector3[SheepRecord.WoolSegments], normals = new Vector3[SheepRecord.WoolSegments];

        static Fleece()
        {
            for (var i = 0; i < positions.Length; i++)
            {
                var around = Rad(-112.5 + 25.0 * (i % Columns)); // 0 — хребет
                var along = Rad(-63 + 21.0 * (i / Columns));
                var unit = new Vector3((float)(Math.Cos(along) * Math.Sin(around)), (float)(Math.Cos(along) * Math.Cos(around)), (float)Math.Sin(along));
                positions[i] = unit * Radii;
                normals[i] = Vector3.Normalize(unit / Radii);
            }
        }

        static double Rad(double degrees) => degrees * Math.PI / 180;
        public static Vector3 Position(int i) => positions[i];
        public static Vector3 Normal(int i) => normals[i];

        /// <summary>Ближняя точка туловища на луче взгляда. Дальняя сторона недостижима: луч останавливается на ближней.</summary>
        public static bool Hit(Vector3 origin, Vector3 direction, out float distance)
        {
            var r = Radii * 1.08f; // шерсть чуть толще тела
            Vector3 o = origin / r, d = direction / r;
            float a = Vector3.Dot(d, d), b = Vector3.Dot(o, d), c = Vector3.Dot(o, o) - 1, disc = b * b - a * c;
            distance = disc >= 0 && c > 0 ? (-b - (float)Math.Sqrt(disc)) / a : -1;
            return distance > 0;
        }

        /// <summary>Сегменты с шерстью под инструментом: рядом с точкой касания и повёрнутые к игроку.</summary>
        public static void Touch(Vector3 origin, Vector3 direction, float radius, int[] wool, List<int> result, out bool contact, out float distance)
        {
            result.Clear();
            contact = Hit(origin, direction, out distance);
            if (!contact) return;
            var point = origin + direction * distance;
            for (var i = 0; i < positions.Length; i++)
                if (wool[i] > 0 && Vector3.Distance(positions[i], point) <= radius && Vector3.Dot(normals[i], origin - positions[i]) > 0) result.Add(i);
        }
    }
}
