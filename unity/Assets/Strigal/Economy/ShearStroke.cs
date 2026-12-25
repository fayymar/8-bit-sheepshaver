using System;
using System.Collections.Generic;
using System.Numerics;
using Strigal.Core;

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
        Vector3 origin, direction, right;
        int pulse;
        double spin;
        bool active;

        /// <summary>Инструмент касается шерсти или тела овцы.</summary>
        public bool Contact { get; private set; }
        public float Distance { get; private set; }
        /// <summary>Сколько щелчков лезвий сделано за последний кадр. У машинок срез непрерывный.</summary>
        public int Pulses { get; private set; }

        public void Stop() { active = false; Contact = false; time = units = spin = 0; pulse = Pulses = 0; }

        /// <param name="station">Стол, на котором овца.</param>
        /// <summary>Один кадр удержания. Луч — в координатах туловища овцы.</summary>
        public CutResult Advance(Farm farm, Vector3 from, Vector3 dir, Vector3 side, double seconds, string station = StationIds.Table)
        {
            if (!active) { origin = from; direction = dir; right = side; active = true; }
            Pulses = 0;
            var tool = farm.Tool;
            var zone = farm.Zone;
            var pulseSteps = Math.Max(1, (int)Math.Round(tool.PulseMs * StepsPerSecond / 1000.0));
            var before = time;
            time += Math.Min(seconds, MaxFrame);
            Vector3 o0 = origin, d0 = direction, r0 = right;
            origin = from;
            direction = dir;
            right = side;
            var span = time;
            long grams = 0;
            var full = false;
            for (var n = 1; time >= 1.0 / StepsPerSecond - 1e-9; n++) // запас на округление: иначе на границе теряется шаг, а у ножниц целый щелчок
            {
                time -= 1.0 / StepsPerSecond;
                var k = span > before ? (float)Math.Min(1, (n / (double)StepsPerSecond - before) / (span - before)) : 1;
                var sheep = farm.On(station);
                if (sheep == null) break;
                Fleece.Touch(Vector3.Lerp(o0, from, k), Vector3.Normalize(Vector3.Lerp(d0, dir, k)), Vector3.Lerp(r0, side, k), zone, sheep.Wool, touched, out var contact, out var distance);
                Contact = contact;
                Distance = distance;
                spin = Math.Min(1, spin + 1000.0 / StepsPerSecond / tool.SpinUpMs); // мотор набирает обороты
                if (!contact) continue;
                units += spin * farm.ShearUnitsPerSecond / StepsPerSecond;
                if (++pulse < pulseSteps) continue;
                pulse = 0;
                Pulses++;
                var whole = (long)units;
                units -= whole;
                var r = farm.Cut(touched, whole, station);
                grams += r.Grams;
                full = r.BagFull;
                if (r.Finished) { Stop(); return new CutResult(grams, false, true); }
                if (full) break;
            }
            return new CutResult(grams, full, false);
        }
    }
}
