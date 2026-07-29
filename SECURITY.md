# Security Policy

脆弱性の詳細はpublic issueへ投稿せず、GitHubの **Security → Report a vulnerability** からprivate reportを送ってください。

特に、悪意あるGLB/glTF、manifest path traversal、Unity Editor script実行、development serverの外部公開に関する問題を対象とします。影響version、再現手順、最小入力、影響、回避策を含めてください。

本projectのdevelopment serverは既定でlocal検証用です。信頼できないassetを処理する場合やnetworkへ公開する場合は、sandbox、origin制限、容量上限、認証を別途用意してください。
