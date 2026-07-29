#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace Hunyuan3D
{
    public static class Hunyuan3DBatchBuild
    {
        [MenuItem("Hunyuan3D/Build/Batch Build")]
        public static void Perform()
        {
            string buildPath = GetArgument("-hunyuanBuildPath", "Artifacts/Build/Hunyuan3DGame.app");
            BuildTarget target = ParseBuildTarget(GetArgument("-hunyuanBuildTarget", "StandaloneOSX"));
            Hunyuan3DValidationResult validation = Hunyuan3DProjectValidator.Validate(true);
            WriteValidationReport(validation);
            if (!validation.IsValid)
            {
                throw new InvalidOperationException("Hunyuan3D project validation failed; build was not started.");
            }

            List<string> scenePaths = new List<string>();
            EditorBuildSettingsScene[] configuredScenes = EditorBuildSettings.scenes;
            for (int index = 0; index < configuredScenes.Length; index++)
            {
                if (configuredScenes[index].enabled)
                {
                    scenePaths.Add(configuredScenes[index].path);
                }
            }

            if (scenePaths.Count == 0)
            {
                throw new InvalidOperationException("有効な Scene が Build Settings にありません。");
            }

            string projectRoot = Directory.GetParent(Application.dataPath).FullName;
            string absoluteBuildPath = Path.IsPathRooted(buildPath)
                ? buildPath
                : Path.Combine(projectRoot, buildPath);
            string parent = Directory.GetParent(absoluteBuildPath).FullName;
            Directory.CreateDirectory(parent);

            BuildPlayerOptions options = new BuildPlayerOptions
            {
                scenes = scenePaths.ToArray(),
                locationPathName = absoluteBuildPath,
                target = target,
                options = BuildOptions.StrictMode
            };
            BuildReport report = BuildPipeline.BuildPlayer(options);
            string result = report.summary.result.ToString();
            Debug.Log("[Hunyuan3D] Batch build finished: " + result + " / " + absoluteBuildPath);
            if (report.summary.result != BuildResult.Succeeded)
            {
                throw new InvalidOperationException("Unity batch build failed: " + result);
            }
        }

        private static BuildTarget ParseBuildTarget(string value)
        {
            if (string.Equals(value, "StandaloneOSX", StringComparison.OrdinalIgnoreCase))
            {
                return BuildTarget.StandaloneOSX;
            }
            if (string.Equals(value, "StandaloneWindows64", StringComparison.OrdinalIgnoreCase))
            {
                return BuildTarget.StandaloneWindows64;
            }
            if (string.Equals(value, "StandaloneLinux64", StringComparison.OrdinalIgnoreCase))
            {
                return BuildTarget.StandaloneLinux64;
            }
            throw new ArgumentException("Unsupported -hunyuanBuildTarget: " + value);
        }

        private static string GetArgument(string name, string defaultValue)
        {
            string[] arguments = Environment.GetCommandLineArgs();
            for (int index = 0; index < arguments.Length - 1; index++)
            {
                if (arguments[index] == name)
                {
                    return arguments[index + 1];
                }
            }
            return defaultValue;
        }

        private static void WriteValidationReport(Hunyuan3DValidationResult result)
        {
            string projectRoot = Directory.GetParent(Application.dataPath).FullName;
            string reportDirectory = Path.Combine(projectRoot, "Artifacts");
            Directory.CreateDirectory(reportDirectory);
            var report = new Hunyuan3DValidationReport
            {
                valid = result.IsValid,
                errors = result.Errors.ToArray(),
                warnings = result.Warnings.ToArray()
            };
            File.WriteAllText(
                Path.Combine(reportDirectory, "validation_report.json"),
                JsonUtility.ToJson(report, true));
        }

        [Serializable]
        private sealed class Hunyuan3DValidationReport
        {
            public bool valid;
            public string[] errors;
            public string[] warnings;
        }
    }
}
#endif
