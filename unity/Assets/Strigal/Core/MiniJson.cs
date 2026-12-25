using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace Strigal.Core
{
    /// <summary>
    /// Строгий JSON для сейвов и таблиц. Числа только целые и сразу long: дробь, экспонента
    /// или выход за long — ошибка, поэтому потерять точность через double нельзя.
    /// </summary>
    public static class MiniJson
    {
        const int MaxDepth = 32;

        public static object Parse(string text)
        {
            var p = new Parser(text ?? throw new FormatException("JSON: null"));
            var value = p.Value(0);
            p.End();
            return value;
        }

        public static string Write(object value)
        {
            var sb = new StringBuilder();
            Write(sb, value, 0);
            return sb.Append('\n').ToString();
        }

        static void Write(StringBuilder sb, object value, int indent)
        {
            switch (value)
            {
                case null: sb.Append("null"); break;
                case bool b: sb.Append(b ? "true" : "false"); break;
                case int i: sb.Append(i.ToString(CultureInfo.InvariantCulture)); break;
                case long l: sb.Append(l.ToString(CultureInfo.InvariantCulture)); break;
                case string s: WriteString(sb, s); break;
                case IDictionary<string, object> map:
                    var first = true;
                    sb.Append('{');
                    foreach (var kv in map)
                    {
                        NewLine(sb, indent + 1, ref first);
                        WriteString(sb, kv.Key);
                        sb.Append(": ");
                        Write(sb, kv.Value, indent + 1);
                    }
                    if (!first) sb.Append('\n').Append(' ', indent * 2);
                    sb.Append('}');
                    break;
                case IEnumerable<object> list:
                    var firstItem = true;
                    sb.Append('[');
                    foreach (var item in list)
                    {
                        NewLine(sb, indent + 1, ref firstItem);
                        Write(sb, item, indent + 1);
                    }
                    if (!firstItem) sb.Append('\n').Append(' ', indent * 2);
                    sb.Append(']');
                    break;
                default: throw new ArgumentException("JSON: unsupported type " + value.GetType());
            }
        }

        static void NewLine(StringBuilder sb, int indent, ref bool first)
        {
            if (!first) sb.Append(',');
            first = false;
            sb.Append('\n').Append(' ', indent * 2);
        }

        static void WriteString(StringBuilder sb, string s)
        {
            sb.Append('"');
            foreach (var c in s)
            {
                if (c == '"' || c == '\\') sb.Append('\\').Append(c);
                else if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4"));
                else sb.Append(c);
            }
            sb.Append('"');
        }

        sealed class Parser
        {
            readonly string s;
            int i;
            public Parser(string text) { s = text; if (s.Length > 0 && s[0] == '\uFEFF') i = 1; }

            FormatException Fail(string why) => new FormatException("JSON: " + why + " at " + i);
            void Space() { while (i < s.Length && (s[i] == ' ' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t')) i++; }
            public void End() { Space(); if (i != s.Length) throw Fail("trailing data"); }
            char Next() { Space(); if (i >= s.Length) throw Fail("unexpected end"); return s[i]; }
            void Expect(char c) { if (Next() != c) throw Fail("expected " + c); i++; }

            public object Value(int depth)
            {
                if (depth > MaxDepth) throw Fail("too deep");
                var c = Next();
                if (c == '{') return Map(depth);
                if (c == '[') return List(depth);
                if (c == '"') return Str();
                if (c == '-' || (c >= '0' && c <= '9')) return Number();
                if (Word("true")) return true;
                if (Word("false")) return false;
                if (Word("null")) return null;
                throw Fail("unexpected character");
            }

            bool Word(string w)
            {
                if (string.CompareOrdinal(s, i, w, 0, w.Length) != 0) return false;
                i += w.Length;
                return true;
            }

            Dictionary<string, object> Map(int depth)
            {
                var map = new Dictionary<string, object>();
                Expect('{');
                if (Next() == '}') { i++; return map; }
                while (true)
                {
                    if (Next() != '"') throw Fail("expected key");
                    var key = Str();
                    Expect(':');
                    if (map.ContainsKey(key)) throw Fail("duplicate key " + key);
                    map[key] = Value(depth + 1);
                    if (Next() == ',') { i++; continue; }
                    Expect('}');
                    return map;
                }
            }

            List<object> List(int depth)
            {
                var list = new List<object>();
                Expect('[');
                if (Next() == ']') { i++; return list; }
                while (true)
                {
                    list.Add(Value(depth + 1));
                    if (Next() == ',') { i++; continue; }
                    Expect(']');
                    return list;
                }
            }

            object Number()
            {
                var start = i;
                if (s[i] == '-') i++;
                var digits = i;
                while (i < s.Length && s[i] >= '0' && s[i] <= '9') i++;
                if (i == digits || (s[digits] == '0' && i - digits > 1)) throw Fail("bad number");
                if (i < s.Length && (s[i] == '.' || s[i] == 'e' || s[i] == 'E')) throw Fail("only integers are allowed");
                if (!long.TryParse(s.Substring(start, i - start), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var n))
                    throw Fail("number out of 64-bit range");
                return n;
            }

            string Str()
            {
                var sb = new StringBuilder();
                i++;
                while (true)
                {
                    if (i >= s.Length) throw Fail("unterminated string");
                    var c = s[i++];
                    if (c == '"') return sb.ToString();
                    if (c < ' ') throw Fail("control character in string");
                    if (c != '\\') { sb.Append(c); continue; }
                    if (i >= s.Length) throw Fail("unterminated escape");
                    c = s[i++];
                    switch (c)
                    {
                        case '"': case '\\': case '/': sb.Append(c); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'u':
                            if (i + 4 > s.Length || !ushort.TryParse(s.Substring(i, 4), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var u))
                                throw Fail("bad \\u escape");
                            sb.Append((char)u);
                            i += 4;
                            break;
                        default: throw Fail("bad escape");
                    }
                }
            }
        }
    }
}
