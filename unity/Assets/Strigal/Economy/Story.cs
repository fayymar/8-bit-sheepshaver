using System.Collections.Generic;
using System.Linq;
using Strigal.Core;

namespace Strigal.Economy
{
    /// <summary>Письмо и условие, при котором оно приходит. Строки: letter.&lt;id&gt;.from / title / text.</summary>
    public sealed class Letter
    {
        public enum When { Start, FirstDelivery, Plan, Gold, Credited }
        public readonly string Id;
        public readonly When Trigger;
        /// <summary>Номер плана с нуля или граммы зачёта.</summary>
        public readonly long Value;
        public Letter(string id, When trigger, long value = 0) { Id = id; Trigger = trigger; Value = value; }
    }

    /// <summary>
    /// Вся почта по порядку. Пришло письмо или нет, следует из состояния фермы, поэтому в сейве хранится только прочитанное:
    /// письмо нельзя ни потерять, ни получить дважды.
    /// </summary>
    public static class Letters
    {
        const long Ton = 1_000_000;
        public static readonly IReadOnlyList<Letter> All = new[]
        {
            new Letter("start", Letter.When.Start),
            new Letter("delivery", Letter.When.FirstDelivery),
            new Letter("letter_probation", Letter.When.Plan, 0),
            new Letter("gold", Letter.When.Gold),
            new Letter("letter_staff", Letter.When.Plan, 1),
            new Letter("letter_brigadier", Letter.When.Plan, 2),
            new Letter("letter_section_chief", Letter.When.Plan, 3),
            new Letter("mass_5000", Letter.When.Credited, 5_000 * Ton),
            new Letter("mass_10000", Letter.When.Credited, 10_000 * Ton),
            new Letter("letter_production_manager", Letter.When.Plan, 4),
            new Letter("mass_50000", Letter.When.Credited, 50_000 * Ton),
            new Letter("mass_75000", Letter.When.Credited, 75_000 * Ton),
            new Letter("mass_90000", Letter.When.Credited, 90_000 * Ton),
            new Letter("mass_99000", Letter.When.Credited, 99_000 * Ton),
            new Letter("letter_director", Letter.When.Plan, 5),
        };
        public static bool Known(string id) => All.Any(l => l.Id == id);
    }

    /// <summary>Почта, помещение №7 и финал. Ничего не начисляет: после финала ферма просто закончена.</summary>
    public sealed partial class Farm
    {
        public bool Arrived(Letter l)
        {
            switch (l.Trigger)
            {
                case Letter.When.Start: return true;
                case Letter.When.FirstDelivery: return State.FactGrams > 0;
                // письмо о плане приходит вместе с его событием, а не раньше сообщения о сдаче
                case Letter.When.Plan: return State.MilestonesGiven > l.Value;
                case Letter.When.Gold: return GoldOpen;
                default: return State.CreditedGrams >= l.Value;
            }
        }
        public IEnumerable<Letter> Mail => Letters.All.Where(Arrived);
        public bool IsRead(Letter l) => State.LettersRead.Contains(l.Id);
        public int Unread { get { var n = 0; foreach (var l in Letters.All) if (Arrived(l) && !IsRead(l)) n++; return n; } }
        /// <returns>true, если письмо открыто впервые.</returns>
        public bool Read(Letter l) => Arrived(l) && State.LettersRead.Add(l.Id);

        public bool Ended => State.Ending != "";
        public bool CanEnterRoom => DoorOpen && !Ended;
        public bool Did(string step) => State.Room.Contains(step);

        public bool ReadReport() => CanEnterRoom && State.Room.Add(RoomSteps.Report);
        public bool ReadOriginal() => CanEnterRoom && State.Room.Add(RoomSteps.Original);
        /// <summary>Исправить единицы можно, только увидев оригинал заявки.</summary>
        public bool FixUnits() => CanEnterRoom && Did(RoomSteps.Original) && State.Room.Add(RoomSteps.Units);

        public bool CanFinish(string ending)
        {
            if (!CanEnterRoom || !EndingIds.All.Contains(ending)) return false;
            if (ending == EndingIds.Positive) return Did(RoomSteps.Report);
            return ending != EndingIds.Secret || Did(RoomSteps.Units);
        }

        /// <summary>Закончить прохождение. Ровно один финал: второй вызов ничего не меняет.</summary>
        public bool Finish(string ending)
        {
            if (!CanFinish(ending)) return false;
            State.Ending = ending;
            return true;
        }
    }
}
