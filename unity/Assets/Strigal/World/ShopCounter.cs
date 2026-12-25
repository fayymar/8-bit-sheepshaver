using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;

namespace Strigal.World
{
    /// <summary>Временный прилавок: три ряда покупок, колесо или Z/X листает, E покупает. Настоящий магазин — M5.</summary>
    public sealed class ShopCounter : Station
    {
        const int Lines = 3;
        public GameRoot root;
        public PlaySession session;
        public Interactor interactor;
        public ShopLine Line { get; private set; }

        Offer Offer => root.Farm.Next(Line);
        public override string PromptKey => Key((Line == ShopLine.Tool ? "tool" : Line == ShopLine.Speed ? "speed" : "width")
            + (Offer.SoldOut ? ".owned" : Offer.Cost > root.Data.Coins ? ".short" : ".buy"));

        public override object[] PromptArgs
        {
            get
            {
                var o = Offer;
                return new object[]
                {
                    o.Cost, root.Data.Coins, System.Math.Max(0, o.Cost - root.Data.Coins), (int)Line + 1, Lines,
                    o.BonusNow, o.BonusNext, o.Tool != null ? new TextKey("tool." + o.Tool.Id) : (object)"", root.Data.Tools.Count + 1,
                };
            }
        }
        public override bool PromptIsAction => !Offer.SoldOut;

        void Update()
        {
            if (session.State != PlayState.Playing || interactor.Target != this) return;
            var scroll = session.RotateStep.ReadValue<float>();
            var step = session.Rotate.WasPressedThisFrame() ? session.Rotate.ReadValue<float>() : scroll;
            if (Mathf.Abs(step) > 0.01f) Line = (ShopLine)(((int)Line + (step > 0 ? 1 : Lines - 1)) % Lines);
        }

        public override string Use(PlayerController player)
        {
            var o = Offer;
            MessageArgs = null;
            if (o.SoldOut) return Key("owned");
            if (!root.Farm.TryBuy(Line)) return Key("used");
            root.Save();
            MessageArgs = new object[] { new TextKey(o.Tool != null ? "tool." + o.Tool.Id : "upgrade." + (Line == ShopLine.Speed ? "speed" : "width")), root.Data.Tools.Count };
            return Key(o.Tool != null ? "bought_tool" : "bought");
        }
    }
}
