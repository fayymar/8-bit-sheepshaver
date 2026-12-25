using System;
using System.Collections.Generic;
using System.Numerics;

namespace Strigal.Economy
{
    /// <summary>
    /// Ведение инструмента по шерсти. Кадр делится на равные шаги, взгляд между кадрами интерполируется,
    /// поэтому срез не зависит от частоты кадров.
    /// </summary>
    public sealed class ShearStroke
    {
        public const int StepsPerSecond = 120;
        const double MaxFrame = 0.25; // подвисание не должно срезать пол-овцы разом
        readonly List<int> touched = new List<int>();
        double time, units;
        Vector3 origin, direction;
        bool active;

        /// <summary>Инструмент касается шерсти или тела овцы.</summary>
        public bool Contact { get; private set; }
        public float Distance { get; private set; }

        public void Stop() { active = false; Contact = false; time = 0; }

        /// <summary>Один кадр удержания. Луч — в координатах туловища овцы.</summary>
        public CutResult Advance(Farm farm, Vector3 from, Vector3 dir, double seconds)
        {
            if (!active) { origin = from; direction = dir; active = true; }
            var before = time;
            time += Math.Min(seconds, MaxFrame);
            Vector3 o0 = origin, d0 = direction;
            origin = from;
            direction = dir;
            var span = time;
            long grams = 0;
            var full = false;
            for (var n = 1; time >= 1.0 / StepsPerSecond; n++)
            {
                time -= 1.0 / StepsPerSecond;
                var k = span > before ? (float)Math.Min(1, (n / (double)StepsPerSecond - before) / (span - before)) : 1;
                var sheep = farm.OnTable;
                if (sheep == null) break;
                Fleece.Touch(Vector3.Lerp(o0, from, k), Vector3.Normalize(Vector3.Lerp(d0, dir, k)), farm.Balance.ShearRadiusMm / 1000f, sheep.Wool, touched, out var contact, out var distance);
                Contact = contact;
                Distance = distance;
                if (!contact) continue;
                units += farm.ShearUnitsPerSecond / (double)StepsPerSecond;
                var whole = (long)units;
                units -= whole;
                var r = farm.Cut(touched, whole);
                grams += r.Grams;
                full = r.BagFull;
                if (r.Finished) { Stop(); return new CutResult(grams, false, true); }
                if (full) break;
            }
            return new CutResult(grams, full, false);
        }
    }
}
