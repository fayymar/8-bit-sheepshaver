using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using Strigal.Economy;

namespace Strigal.Simulation
{
    static class Program
    {
        static double Q(IEnumerable<double> values, double q)
        {
            var v = values.OrderBy(x => x).ToArray();
            if (v.Length == 0) return double.NaN;
            var at = q * (v.Length - 1);
            var i = (int)at;
            return i + 1 < v.Length ? v[i] + (v[i + 1] - v[i]) * (at - i) : v[i];
        }

        static string Three(IEnumerable<double> v, string f) { var a = v.ToArray(); return a.Length == 0 ? "—" : Q(a, .1).ToString(f) + " / " + Q(a, .5).ToString(f) + " / " + Q(a, .9).ToString(f); }

        static string Fingerprint(Result r)
        {
            var text = r.TotalS.ToString("R") + "|" + r.FactGrams + "|" + r.Left + "|" + string.Join(",", r.Purchases.Select(x => x.Id + x.Level + "@" + x.AtS.ToString("R")));
            using var sha = SHA256.Create();
            return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(text))).Replace("-", "").Substring(0, 16);
        }

        /// <summary>sim &lt;balance.json&gt; [--seeds 30] [--first-seed 1] [--profile id] [--gold-cap 10] [--out папка] [--manual-scale 1.0]</summary>
        static int Main(string[] args)
        {
            Console.OutputEncoding = new UTF8Encoding(false);
            string Option(string name, string fallback) { var i = Array.IndexOf(args, name); return i >= 0 ? args[i + 1] : fallback; }
            var bytes = File.ReadAllBytes(args[0]);
            var text = Encoding.UTF8.GetString(bytes);
            var b = BalanceConfig.Parse(text);
            string hash;
            using (var sha = SHA256.Create()) hash = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(text.Replace("\r\n", "\n")))).Replace("-", "").Substring(0, 16);
            int seeds = int.Parse(Option("--seeds", "30")), first = int.Parse(Option("--first-seed", "1"));
            Assume.GoldWaitingMax = int.Parse(Option("--gold-cap", "10"));
            var scale = double.Parse(Option("--manual-scale", "1"));
            var only = Option("--profile", null);
            var profiles = Profile.All.Where(p => only == null || p.Id == only).ToArray();
            foreach (var p in profiles) { p.ManualHelpers = Math.Min(1, p.ManualHelpers * scale); p.ManualAuto = Math.Min(1, p.ManualAuto * scale); }

            var jobs = profiles.SelectMany(p => Enumerable.Range(first, seeds).Select(s => (p, (ulong)s))).ToArray();
            var results = new Result[jobs.Length];
            Parallel.For(0, jobs.Length, new ParallelOptions { MaxDegreeOfParallelism = Math.Max(1, Environment.ProcessorCount / 2) },
                i => { results[i] = new World(b, jobs[i].p, jobs[i].Item2).Run(); results[i].Hash = Fingerprint(results[i]); });
            // повторяемость: первый seed каждого профиля ещё раз
            foreach (var p in profiles)
            {
                var again = Fingerprint(new World(b, p, (ulong)first).Run());
                if (again != results.First(r => r.Profile == p.Id).Hash) { Console.WriteLine("REPEAT FAIL " + p.Id); return 1; }
            }

            var o = new StringBuilder();
            o.AppendLine($"balance={b.Version} hash={hash} seeds={first}..{first + seeds - 1} goldCap={Assume.GoldWaitingMax} manualScale={scale} repeat=ok");
            o.AppendLine();
            o.AppendLine("| Профиль | Дошли | Часы p10/p50/p90 | Первая покупка, мин | Первый работник, мин | Полная автоцепочка, мин | Самая длинная пауза без покупок, мин | Начало этой паузы, мин |");
            o.AppendLine("|---|---|---|---|---|---|---|---|");
            foreach (var g in results.GroupBy(r => r.Profile))
                o.AppendLine($"| {Title(g.Key)} | {g.Count(r => r.Finished)}/{g.Count()} | {Three(g.Select(r => r.TotalS / 3600), "0.00")} | {Three(g.Select(r => r.FirstPurchaseS / 60), "0.0")} | {Three(g.Where(r => r.FirstWorkerS > 0).Select(r => r.FirstWorkerS / 60), "0")} | {Three(g.Where(r => r.FullAutoS > 0).Select(r => r.FullAutoS / 60), "0")} | {Three(g.Select(r => r.LongestGapS / 60), "0.0")} | {Q(g.Select(r => r.LongestGapAtS / 60), .5):0} |");
            o.AppendLine();
            o.AppendLine("Время выполнения планов, минуты от начала, p10/p50/p90:");
            o.AppendLine();
            o.AppendLine("| Профиль | 1 | 2 | 3 | 4 | 5 | 6 |");
            o.AppendLine("|---|---|---|---|---|---|---|");
            foreach (var g in results.GroupBy(r => r.Profile))
                o.AppendLine("| " + Title(g.Key) + " | " + string.Join(" | ", Enumerable.Range(0, 6).Select(i => Three(g.Where(r => r.PlanS[i] > 0).Select(r => r.PlanS[i] / 60), "0"))) + " |");
            o.AppendLine();
            o.AppendLine("Паузы между покупками по этапам (овцы не считаются), минуты, медиана / 90% / самая длинная из медианных прохождений:");
            o.AppendLine();
            o.AppendLine("| Профиль | 1 | 2 | 3 | 4 | 5 | 6 |");
            o.AppendLine("|---|---|---|---|---|---|---|");
            foreach (var g in results.GroupBy(r => r.Profile))
                o.AppendLine("| " + Title(g.Key) + " | " + string.Join(" | ", Enumerable.Range(0, 6).Select(i =>
                {
                    var gaps = g.Select(r => Gaps(r, i)).ToArray();
                    var all = gaps.SelectMany(x => x).ToArray();
                    return all.Length == 0 ? "—" : Q(all, .5).ToString("0.0") + " / " + Q(all, .9).ToString("0.0") + " / " + Q(gaps.Where(x => x.Length > 0).Select(x => x.Max()), .5).ToString("0.0");
                })) + " |");
            foreach (var g in results.GroupBy(r => r.Profile))
            {
                o.AppendLine();
                o.AppendLine($"**{Title(g.Key)}** (медианы)");
                o.AppendLine();
                o.AppendLine("| Этап | Доход, монет/мин | Доля золота | Доля работников и машин | Чаще всего держит |");
                o.AppendLine("|---|---|---|---|---|");
                for (var i = 0; i < 6; i++)
                {
                    var has = g.Where(r => r.StageIncome[i] > 0).ToArray();
                    if (has.Length == 0) continue;
                    var neck = has.GroupBy(r => r.StageNeck[i].Split(' ')[0]).OrderByDescending(x => x.Count()).First();
                    o.AppendLine($"| {i + 1} | {Q(has.Select(r => r.StageIncome[i]), .5):0} | {Q(has.Select(r => r.StageGoldShare[i]), .5):P0} | {Q(has.Select(r => r.StageAutoShare[i]), .5):P0} | {neck.Key} ({neck.Count()} из {has.Length}) |");
                }
                o.AppendLine();
                o.AppendLine($"Стрижек: вручную {Q(g.Select(r => (double)r.ManualShears), .5):0}, золотых {Q(g.Select(r => (double)r.GoldShears), .5):0}, работники и машины {Q(g.Select(r => (double)r.AutoShears), .5):0}. " +
                    $"Заработано {Q(g.Select(r => (double)r.Earned), .5):0}, потрачено {Q(g.Select(r => (double)r.Spent), .5):0}, осталось {Q(g.Select(r => (double)r.Left), .5):0} монет. Не куплено уровней {Q(g.Select(r => (double)r.Unsold), .5):0} на {Q(g.Select(r => r.UnsoldCost), .5):0} монет. " +
                    $"Готовых овец ждёт в среднем {Q(g.Select(r => r.MeanReady), .5):0.0}, пик {Q(g.Select(r => r.PeakReady), .5):0}; пик золотых {Q(g.Select(r => (double)r.PeakGold), .5):0}.");
            }
            Console.WriteLine(o);
            var dir = Option("--out", null);
            if (dir != null)
            {
                Directory.CreateDirectory(dir);
                File.WriteAllText(Path.Combine(dir, "summary.md"), o.ToString());
                File.WriteAllLines(Path.Combine(dir, "runs.csv"), new[] { "profile,seed,finished,total_h,first_purchase_min,first_worker_min,full_auto_min,longest_gap_min,plan1_min,plan2_min,plan3_min,plan4_min,plan5_min,plan6_min,earned,spent,manual,gold,auto,fingerprint" }
                    .Concat(results.Select(r => $"{r.Profile},{r.Seed},{r.Finished},{r.TotalS / 3600:0.000},{r.FirstPurchaseS / 60:0.00},{r.FirstWorkerS / 60:0.0},{r.FullAutoS / 60:0.0},{r.LongestGapS / 60:0.0},{string.Join(",", r.PlanS.Select(x => (x / 60).ToString("0.0")))},{r.Earned},{r.Spent},{r.ManualShears},{r.GoldShears},{r.AutoShears},{r.Hash}")));
                foreach (var g in results.GroupBy(r => r.Profile).Where(g => g.Key == "mixed"))
                {
                    var middle = g.OrderBy(r => r.TotalS).ElementAt(g.Count() / 2);
                    File.WriteAllLines(Path.Combine(dir, "purchases_mixed.csv"), new[] { $"# seed={middle.Seed} total_h={middle.TotalS / 3600:0.00}; T_afford при нулевом остатке; T_payback пуст, если дохода не прибавилось", "at_min,id,level,cost,income_before,income_after,t_afford_min,t_payback_min" }
                        .Concat(middle.Purchases.Select(x => $"{x.AtS / 60:0.0},{x.Id},{x.Level},{x.Cost},{x.BeforeRate:0},{x.AfterRate:0},{(x.AffordMin < 0 ? "" : x.AffordMin.ToString("0.0"))},{(x.AfterRate - x.BeforeRate > 1e-6 ? (x.Cost / (x.AfterRate - x.BeforeRate)).ToString("0.0") : "")}")));
                }
            }
            return results.All(r => r.Finished) ? 0 : 2;
        }

        /// <summary>Паузы, которые закончились покупкой или завершением плана на этом этапе.</summary>
        static double[] Gaps(Result r, int stage)
        {
            double from = stage == 0 ? 0 : r.PlanS[stage - 1], to = r.PlanS[stage] > 0 ? r.PlanS[stage] : r.TotalS;
            var times = r.Purchases.Where(x => x.Id != "sheep" && x.AtS >= from && x.AtS <= to).Select(x => x.AtS).Distinct().Append(to).ToArray();
            return times.Select((t, i) => (t - (i == 0 ? from : times[i - 1])) / 60).Where(x => x > 0).ToArray();
        }

        static string Title(string id) => Profile.All.First(p => p.Id == id).Title;
    }
}
