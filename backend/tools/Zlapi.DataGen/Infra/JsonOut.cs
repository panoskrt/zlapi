using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Zlapi.DataGen.Infra;

/// <summary>
/// Stable JSON formatting for every generated file: 2-space indent, UTF-8 without BOM, Greek left unescaped,
/// arrays of scalars on one line (coordinates, percentiles), trailing newline.
/// </summary>
internal static class JsonOut
{
    private static readonly JsonSerializerOptions Escaping = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static readonly UTF8Encoding Utf8NoBom = new(encoderShouldEmitUTF8Identifier: false);

    public static string Serialize(JsonNode? node)
    {
        var sb = new StringBuilder();
        Write(sb, node, 0);
        sb.Append('\n');
        return sb.ToString();
    }

    public static void WriteFile(string path, JsonNode? node)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, Serialize(node), Utf8NoBom);
    }

    public static JsonNode ReadFile(string path) =>
        JsonNode.Parse(File.ReadAllText(path, Encoding.UTF8)) ?? throw new InvalidDataException($"{path} is empty");

    private static void Write(StringBuilder sb, JsonNode? node, int indent)
    {
        switch (node)
        {
            case null:
                sb.Append("null");
                break;
            case JsonObject obj:
                if (obj.Count == 0)
                {
                    sb.Append("{}");
                    break;
                }

                sb.Append("{\n");
                var i = 0;
                foreach (var (key, value) in obj)
                {
                    Pad(sb, indent + 1);
                    sb.Append(JsonSerializer.Serialize(key, Escaping)).Append(": ");
                    Write(sb, value, indent + 1);
                    if (++i < obj.Count)
                    {
                        sb.Append(',');
                    }

                    sb.Append('\n');
                }

                Pad(sb, indent);
                sb.Append('}');
                break;
            case JsonArray arr:
                if (arr.Count == 0)
                {
                    sb.Append("[]");
                    break;
                }

                if (arr.All(x => x is null or JsonValue))
                {
                    sb.Append('[');
                    for (var j = 0; j < arr.Count; j++)
                    {
                        if (j > 0)
                        {
                            sb.Append(", ");
                        }

                        Write(sb, arr[j], indent);
                    }

                    sb.Append(']');
                    break;
                }

                sb.Append("[\n");
                for (var j = 0; j < arr.Count; j++)
                {
                    Pad(sb, indent + 1);
                    Write(sb, arr[j], indent + 1);
                    if (j < arr.Count - 1)
                    {
                        sb.Append(',');
                    }

                    sb.Append('\n');
                }

                Pad(sb, indent);
                sb.Append(']');
                break;
            default:
                sb.Append(node.ToJsonString(Escaping));
                break;
        }
    }

    private static void Pad(StringBuilder sb, int indent) => sb.Append(' ', indent * 2);
}
