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
            return Open(HeadCentre, HeadRadii, origin, direction, distance) && Open(FaceCentre, FaceRadii, origin, direction, distance);
        }

        /// <summary>Голова закрывает туловище: сквозь неё не стрижём.</summary>
        static readonly Vector3 HeadCentre = new Vector3(0, 0.18f, 0.60f), HeadRadii = new Vector3(0.13f, 0.17f, 0.19f);
        /// <summary>У SHEEP-01 голова поднята: выше — морда, под ней — шея и грудь.</summary>
        static readonly Vector3 FaceCentre = new Vector3(0, 0.40f, 0.63f), FaceRadii = new Vector3(0.16f, 0.16f, 0.14f);

        static bool Open(Vector3 centre, Vector3 radii, Vector3 origin, Vector3 direction, float distance)
        {
            var d = Enter(origin - centre, direction, radii);
            return d <= 0 || d > distance;
        }

        /// <returns>Расстояние до входа луча в эллипсоид в начале координат или −1.</returns>
        static float Enter(Vector3 origin, Vector3 direction, Vector3 radii)
        {
            Vector3 o = origin / radii, d = direction / radii;
            float a = Vector3.Dot(d, d), b = Vector3.Dot(o, d), c = Vector3.Dot(o, o) - 1, disc = b * b - a * c;
            return disc >= 0 && c > 0 ? (-b - (float)Math.Sqrt(disc)) / a : -1;
        }

        const float AimSlack = 0.027f; // около 1,5 градуса
        static readonly (int x, int y)[] AimOffsets = { (0, 0), (1, 0), (-1, 0), (0, 1), (0, -1) };

        /// <summary>
        /// Для проверок: куда смотреть, чтобы стричь дальше с этого места. false — отсюда шерсти не достать.
        /// Предлагает только то, что инструмент действительно срежет, даже если прицел немного сбит.
        /// </summary>
        public static bool NextAim(Vector3 eye, Vector3 looking, int[] wool, ShearZone zone, out Vector3 point)
        {
            // сначала прямо в участок; если мешает голова или край — в соседний, лишь бы нужный попал в зону
            return Aim(eye, looking, wool, zone, false, out point) || Aim(eye, looking, wool, zone, true, out point) || AimAround(eye, looking, wool, zone, out point);
        }

        /// <summary>Последняя попытка: не в середину участка, а рядом. Так с места игрока достаётся хребет, видный почти вдоль поверхности.</summary>
        static bool AimAround(Vector3 eye, Vector3 looking, int[] wool, ShearZone zone, out Vector3 point)
        {
            const int Reach = 4;
            const float Step = 0.05f;
            point = default;
            var best = -2f;
            for (var i = 0; i < positions.Length; i++)
            {
                if (wool[i] == 0) continue;
                var to = Vector3.Normalize(positions[i] - eye);
                var right = Vector3.Normalize(Vector3.Cross(Vector3.UnitY, to));
                var up = Vector3.Cross(to, right);
                for (var x = -Reach; x <= Reach; x++)
                    for (var y = -Reach; y <= Reach; y++)
                    {
                        var at = positions[i] + (right * x + up * y) * Step;
                        var dir = Vector3.Normalize(at - eye);
                        var close = Vector3.Dot(looking, dir);
                        if (close <= best || !Cuts(i, eye, dir, zone)) continue;
                        best = close;
                        point = at;
                    }
            }
            return best > -2f;
        }

        static bool Aim(Vector3 eye, Vector3 looking, int[] wool, ShearZone zone, bool beside, out Vector3 point)
        {
            point = default;
            var best = -2f;
            for (var at = 0; at < positions.Length; at++)
            {
                if (!beside && wool[at] == 0) continue;
                var dir = Vector3.Normalize(positions[at] - eye);
                var close = Vector3.Dot(looking, dir);
                if (close <= best || Vector3.Dot(normals[at], -dir) < 0.25f) continue;
                var found = !beside && Cuts(at, eye, dir, zone);
                for (var i = 0; beside && !found && i < positions.Length; i++) found = wool[i] > 0 && Cuts(i, eye, dir, zone);
                if (!found) continue;
                best = close;
                point = positions[at];
            }
            return best > -2f;
        }

        static bool Cuts(int segment, Vector3 eye, Vector3 dir, ShearZone zone)
        {
            var right = Vector3.Normalize(Vector3.Cross(Vector3.UnitY, dir));
            var up = Vector3.Cross(dir, right);
            foreach (var (x, y) in AimOffsets)
            {
                var d = Vector3.Normalize(dir + (right * x + up * y) * AimSlack);
                if (!Hit(eye, d, out var distance) || !new Contact(eye, d, right, distance).Reaches(segment, zone)) return false;
            }
            return true;
        }

        /// <summary>Инструмент, приложенный к шерсти: точка и оси зоны на поверхности.</summary>
        readonly struct Contact
        {
            readonly Vector3 origin, point, normal, across, along;
            public Contact(Vector3 origin, Vector3 direction, Vector3 right, float distance)
            {
                this.origin = origin;
                point = origin + direction * distance;
                normal = Vector3.Normalize(point / (Radii * Radii));
                across = Vector3.Normalize(right - normal * Vector3.Dot(right, normal));
                along = Vector3.Cross(normal, across);
            }
            public bool Reaches(int i, ShearZone zone)
            {
                if (Vector3.Dot(normals[i], origin - positions[i]) <= 0) return false;
                var v = positions[i] - point;
                if (-Vector3.Dot(v, normal) > zone.Depth) return false;
                float x = Math.Abs(Vector3.Dot(v, across)) / zone.HalfWidth, y = Math.Abs(Vector3.Dot(v, along)) / zone.HalfLength;
                return zone.Comb ? x <= 1 && y <= 1 : x * x + y * y <= 1;
            }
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
            var tool = new Contact(origin, direction, right, distance);
            for (var i = 0; i < positions.Length; i++) if (wool[i] > 0 && tool.Reaches(i, zone)) result.Add(i);
        }
    }
}
