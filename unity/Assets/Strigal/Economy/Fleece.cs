using System;
using System.Collections.Generic;
using System.Numerics;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>Зона среза в метрах.</summary>
    public readonly struct ShearZone
    {
        public readonly bool Comb;
        public readonly float HalfWidth, HalfLength, Depth;
        public ShearZone(bool comb, float halfWidth, float halfLength, float depth) { Comb = comb; HalfWidth = halfWidth; HalfLength = halfLength; Depth = depth; }
    }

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
            distance = Enter(origin, direction, Radii * 1.08f); // шерсть чуть толще тела
            if (distance <= 0) return false;
            var head = Enter(origin - HeadCentre, direction, HeadRadii);
            return head <= 0 || head > distance;
        }

        /// <summary>Голова закрывает туловище: сквозь неё не стрижём.</summary>
        static readonly Vector3 HeadCentre = new Vector3(0, 0.18f, 0.60f), HeadRadii = new Vector3(0.13f, 0.17f, 0.19f);

        /// <returns>Расстояние до входа луча в эллипсоид в начале координат или −1.</returns>
        static float Enter(Vector3 origin, Vector3 direction, Vector3 radii)
        {
            Vector3 o = origin / radii, d = direction / radii;
            float a = Vector3.Dot(d, d), b = Vector3.Dot(o, d), c = Vector3.Dot(o, o) - 1, disc = b * b - a * c;
            return disc >= 0 && c > 0 ? (-b - (float)Math.Sqrt(disc)) / a : -1;
        }

        /// <summary>
        /// Сегменты с шерстью под инструментом. Зона лежит на поверхности в точке касания: ширина вдоль right, длина поперёк.
        /// Не берёт то, что отвёрнуто от игрока или уходит от точки касания глубже гребёнки.
        /// </summary>
        public static void Touch(Vector3 origin, Vector3 direction, Vector3 right, ShearZone zone, int[] wool, List<int> result, out bool contact, out float distance)
        {
            result.Clear();
            contact = Hit(origin, direction, out distance);
            if (!contact) return;
            var point = origin + direction * distance;
            var normal = Vector3.Normalize(point / (Radii * Radii));
            var across = Vector3.Normalize(right - normal * Vector3.Dot(right, normal));
            var along = Vector3.Cross(normal, across);
            for (var i = 0; i < positions.Length; i++)
            {
                if (wool[i] <= 0 || Vector3.Dot(normals[i], origin - positions[i]) <= 0) continue;
                var v = positions[i] - point;
                if (-Vector3.Dot(v, normal) > zone.Depth) continue;
                float x = Math.Abs(Vector3.Dot(v, across)) / zone.HalfWidth, y = Math.Abs(Vector3.Dot(v, along)) / zone.HalfLength;
                if (zone.Comb ? x <= 1 && y <= 1 : x * x + y * y <= 1) result.Add(i);
            }
        }
    }
}
