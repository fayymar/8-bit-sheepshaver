using System.Linq;
using Strigal.Core;
using Strigal.Economy;
using Strigal.Gameplay;
using UnityEngine;
using UnityEngine.UI;

namespace Strigal.UI
{
    /// <summary>Статистика производства (Tab). Все числа берутся из Farm, здесь только строки.</summary>
    public sealed class StatsScreen : MonoBehaviour
    {
        public const string ScreenId = "stats";
        public GameRoot root;
        public PlaySession session;
        public Font font;
        GameObject screen;
        Text title, close, names, values, note;

        public bool Visible => screen.activeSelf;
        public string Names => names.text;
        public string Values => values.text;
        public string Note => note.text;

        void Awake() => Build();
        void Start() { session.Changed += OnSession; OnSession(); }
        void OnDestroy() => session.Changed -= OnSession;
        void OnSession() { screen.SetActive(session.State == PlayState.Browsing && session.Screen == ScreenId); if (screen.activeSelf) Fill(); }
        void Update() { if (screen.activeSelf) Fill(); }

        void Fill()
        {
            var t = root.Text;
            var f = root.Farm;
            var flow = f.Flow;
            string Kg(long g) => Units.Kg(g, t.Language);
            string Rate(long grams) => flow.Measured ? t.Format("stats.kg_min", Kg(grams)) : t["stats.measuring"];
            title.text = t["stats.title"];
            close.text = t["stats.close"];
            var stations = Enumerable.Range(0, CrewIds.MaxStations).Where(f.StationOpen).ToArray();
            var crew = stations.Length > 0;
            var rows = new[]
            {
                ("stats.fact", t.Format("unit.kg_exact", Kg(f.State.FactGrams))),
                ("stats.credited", Units.Progress(f.State.CreditedGrams, f.Plan.ThresholdGrams, t.Language)),
                ("stats.factor", f.AllPlansDone ? t["stats.plans_done"] : "×" + f.Plan.CreditFactor),
                ("stats.income", flow.Measured ? t.Format("stats.coins_min", flow.CoinsPerMinute) : t["stats.measuring"]),
                ("stats.manual", Rate(flow.ManualGramsPerMinute)),
                ("stats.auto", Rate(flow.AutoGramsPerMinute)),
                ("stats.window", t.Format("stats.window_value", flow.WindowMs / 60_000, flow.WindowMs / 1000 % 60)),
                ("stats.herd", t.Format("stats.herd_value", f.Count(SheepState.ReadyNormal), f.State.Sheep.Count)),
                ("stats.moving", (f.Count(SheepState.Reserved) + f.Count(SheepState.InTransit) + f.Count(SheepState.Returning)).ToString()),
                ("stats.on_tables", f.Count(SheepState.OnStation).ToString()),
                ("stats.growing", f.Count(SheepState.Growing).ToString()),
                ("stats.stations", crew ? t.Format("stats.stations_value", stations.Count(i => f.On(CrewIds.Station(i)) != null), stations.Length) : t["stats.no_crew"]),
                ("stats.waiting", crew ? t.Format("unit.kg_exact", Kg(f.State.Cargo.Values.Sum())) : t["stats.no_crew"]),
            };
            names.text = string.Join("\n", rows.Select(r => t[r.Item1]));
            values.text = string.Join("\n", rows.Select(r => r.Item2));
            var limit = crew ? t["crew.limit." + f.Crew.Main] : t["stats.limit_manual"];
            string forecast;
            if (f.AllPlansDone) forecast = t["stats.forecast_done"];
            else if (!flow.Measured) forecast = t["stats.forecast_measuring"];
            else if (f.MinutesToPlan is long m) forecast = m >= 60 ? t.Format("stats.forecast_hours", m / 60, m % 60) : t.Format("stats.forecast", m);
            else forecast = t["stats.forecast_none"];
            note.text = limit + "\n" + forecast;
        }

        void Build()
        {
            screen = Ui.Canvas("StatsCanvas", transform, 1);
            var p = Ui.Box("Panel", screen.transform, Vector2.zero, new Vector2(900, 660), Ui.Panel).transform;
            title = Ui.Label(p, font, new Vector2(-130, 296), new Vector2(580, 40), 26, TextAnchor.MiddleLeft, Ui.Cream);
            Ui.Button("Close", p, font, new Vector2(310, 296), new Vector2(230, 38), Ui.Muted, 17, session.CloseScreen, out close);
            names = Ui.Label(p, font, new Vector2(-190, 40), new Vector2(460, 430), 19, TextAnchor.UpperLeft, Ui.Soft);
            values = Ui.Label(p, font, new Vector2(235, 40), new Vector2(380, 430), 19, TextAnchor.UpperLeft, Ui.Cream);
            names.lineSpacing = values.lineSpacing = 1.4f;
            note = Ui.Label(Ui.Box("Note", p, new Vector2(0, -258), new Vector2(860, 110), Ui.Card).transform, font, Vector2.zero, new Vector2(820, 100), 19, TextAnchor.MiddleLeft, Ui.Cream);
            screen.SetActive(false);
        }
    }
}
