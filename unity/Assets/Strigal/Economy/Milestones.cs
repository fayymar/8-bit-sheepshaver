using System;
using System.Collections.Generic;

namespace Strigal.Economy
{
    /// <summary>
    /// События сюжета по порядку: письмо за каждый выполненный план и дверь №7 после последнего.
    /// Здесь только ID и порядок; тексты писем придут вместе с сюжетом. ID попадают в проверки и будущую почту, поэтому не переименовываются.
    /// </summary>
    public static class Milestones
    {
        public const string Door = "door_7";
        const string LetterPrefix = "letter_";

        /// <summary>Сколько событий наступило, если выполнено столько планов.</summary>
        public static long Reached(PlanTable plans, long completed) => completed >= plans.Plans.Count ? plans.Plans.Count + 1 : Math.Max(0, completed);

        /// <param name="index">С нуля.</param>
        public static string At(PlanTable plans, long index) =>
            index < plans.Plans.Count ? LetterPrefix + plans.Plans[(int)index].Id : index == plans.Plans.Count ? Door : throw new ArgumentOutOfRangeException(nameof(index));

        public static IEnumerable<string> All(PlanTable plans) { for (var i = 0; i <= plans.Plans.Count; i++) yield return At(plans, i); }
    }

    public sealed partial class Farm
    {
        /// <summary>Дверь №7 открыта, как только зачтены все планы, и больше не закрывается.</summary>
        public bool DoorOpen => AllPlansDone;

        /// <summary>Событие, которое пора показать, или null. Само состояние не меняет.</summary>
        public string NextMilestone => State.MilestonesGiven < Milestones.Reached(Balance.Plans, State.PlansCompleted) ? Milestones.At(Balance.Plans, State.MilestonesGiven) : null;

        /// <summary>Выдать следующее событие. Каждое выдаётся один раз и только после предыдущего.</summary>
        public string TakeMilestone()
        {
            var id = NextMilestone;
            if (id != null) State.MilestonesGiven++;
            return id;
        }

        /// <summary>Сколько улучшений впервые продаётся в плане с этим номером (с единицы).</summary>
        public int OpenedBy(long plan)
        {
            var n = 0;
            foreach (var node in Balance.Catalog.Nodes)
                foreach (var level in node.Levels) if (node.Available && level.Plan == plan) { n++; break; }
            return n;
        }
    }
}
