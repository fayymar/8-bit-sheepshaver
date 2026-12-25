using Strigal.Core;
using Strigal.Gameplay;

namespace Strigal.World
{
    /// <summary>Приёмка: только здесь шерсть становится монетами и зачётом.</summary>
    public sealed class IntakeCounter : Station
    {
        public GameRoot root;
        public override string PromptKey => Key(root.Data.BagGrams > 0 ? "deliver" : "prompt");
        public override object[] PromptArgs => new object[] { new Grams(root.Data.BagGrams) };

        public override string Use(PlayerController player)
        {
            var d = root.Farm.Deliver();
            if (d.Grams == 0) { MessageArgs = null; return Key("used"); }
            root.Save();
            MessageArgs = new object[] { new Grams(d.Grams), d.Coins };
            if (d.PlansAfter == d.PlansBefore) return Key("delivered");
            var plans = root.Farm.Balance.Plans.Plans;
            MessageArgs = new object[] { new Grams(d.Grams), d.Coins, new TextKey("plan." + plans[(int)d.PlansAfter - 1].Id), new TextKey("plan." + root.Farm.Plan.Id), root.Farm.Plan.CreditFactor };
            return Key(root.Farm.AllPlansDone ? "all_plans" : "plan_done");
        }
    }
}
