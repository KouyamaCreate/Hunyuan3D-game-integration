#if UNITY_EDITOR
using System;
using UnityEditor;

namespace Hunyuan3D
{
    public sealed class Hunyuan3DAssetPostprocessor : AssetPostprocessor
    {
        private void OnPreprocessModel()
        {
            if (!assetPath.StartsWith("Assets/Imported/", StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            ModelImporter importer = assetImporter as ModelImporter;
            if (importer == null)
            {
                return;
            }

            // Blender Processor is responsible for converting the GLB to meter units.
            // Unity should not apply an additional file-scale conversion.
            importer.globalScale = 1.0f;
            importer.useFileScale = false;
            importer.importAnimation = true;
        }

        private static void OnPostprocessAllAssets(
            string[] importedAssets,
            string[] deletedAssets,
            string[] movedAssets,
            string[] movedFromAssetPaths)
        {
            for (int index = 0; index < importedAssets.Length; index++)
            {
                if (!Hunyuan3DManifestContract.IsManifestPath(importedAssets[index]))
                {
                    continue;
                }

                // AssetDatabase is not safe to mutate during its own import callback.
                EditorApplication.delayCall += Hunyuan3DImportPipeline.RebuildAll;
                return;
            }
        }
    }
}
#endif
