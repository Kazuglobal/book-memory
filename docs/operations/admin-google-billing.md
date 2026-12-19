# 管理者画面: Gemini API 実績額

開発・デプロイだけでは有効になりません。検証済みの専用課金範囲と読み取り専用の Google Cloud 資格情報が設定された場合だけ、管理者画面を開いた後に BigQuery の Cloud Billing エクスポートを照会します。

## 構成

- `OMO_IDANA_BILLING_PROJECT_EXCLUSIVE=true`: 対象の Google Cloud プロジェクトで、対象 Gemini サービスを Omoidana 以外のシステムが使っていないと確認し、運用者が明示的に設定すること。同じプロジェクト／サービスに別アプリの消費が混在する場合は設定してはいけません。分離（専用プロジェクト、または別途信頼できる帰属情報で絞った BigQuery の認可済みビュー）が完了するまで「未接続」のままにします。
- `OMO_IDANA_BILLING_EXPORT_TABLE`: `project.dataset.gcp_billing_export_v1_XXXXXX_XXXXXX_XXXXXX`（詳細エクスポートも可）。推奨は専用の認可済みビュー `project.dataset.omoidana_gemini_cost_export`。参照列は `project.id`、`service.id`、`cost_type`、`usage_start_time`、`currency`、`cost`、`credits[].amount`、`export_time`。ビューに Omoidana の利用だけが入るよう BigQuery 側で制限してください。ダッシュボード側もプロジェクト／サービスの完全一致で絞ります。
- `OMO_IDANA_BILLING_QUERY_PROJECT`: クエリ実行（費用の帰属）が許可された専用のプロジェクト ID。
- `OMO_IDANA_GEMINI_PROJECT`: Omoidana の Gemini 料金が実際に帰属する Google Cloud プロジェクト ID。
- `OMO_IDANA_GEMINI_BILLING_SERVICE_ID`: 実際の課金エクスポートにある正確な Gemini サービス ID。表示名の部分一致や予想値は使いません。
- `OMO_IDANA_BILLING_LOCATION`: エクスポートの BigQuery ロケーション。
- `OMO_IDANA_BILLING_COVERAGE_START`: 対象範囲のエクスポートがあると検証した最初の日（JST, YYYY-MM-DD）。
- `OMO_IDANA_BILLING_READER_JSON`: 専用のサービスアカウント資格情報を **Worker の秘密変数**として設定。クエリ実行プロジェクトの BigQuery Job User、対象ビューまたは表だけへの BigQuery Data Viewer を最小権限の目安にし、請求先の管理・書込み権限は与えないでください。チャット、コード、PR、ログ、公開環境変数に鍵を載せないでください。利用可能なら組織の鍵レス認証基盤を優先してください。

設定前に Google Cloud 側でエクスポート、帰属範囲、BigQuery の費用・クォータを確認してください。この機能は設定を変更したり、エクスポートを有効にしたり、残高に入金・出金したりしません。クエリは結果キャッシュを利用し、1回当たり1 GiBの読み取り上限を指定しています。BigQuery は別サービスであり、クエリ課金ゼロの保証ではありません。必要に応じて専用クエリプロジェクトの上限や大きなエクスポートを日別に絞った認可済みビューを使ってください。

## 数字の意味

- JST で期間内の利用開始日を集計し、直近3暦日は遅延を見込んで除外します。Google 側の遅延・修正はそれ以前にも発生し得ます。
- 選ばれたサービス／プロジェクトの標準料金・調整を集計（税は対象外）。エクスポートの `cost`、対応するクレジットの符号付き合計、差引後を分けて表示します。通貨はエクスポートの値を使い、異なる通貨は足しません。請求書の合計、預け金の残高、Stripe 売上とは別の数字です。
- 保存されている範囲だけを表示します。未接続、照会失敗、対象行なしは不明とします。API 呼び出し件数や単価から実績額を推測しません。

参考: [標準料金エクスポートの列](https://docs.cloud.google.com/billing/docs/how-to/export-data-bigquery-tables/standard-usage)、[BigQuery の費用管理](https://docs.cloud.google.com/bigquery/docs/best-practices-costs)、[サービスアカウント OAuth](https://developers.google.com/identity/protocols/oauth2/service-account?hl=ja)。

## 検証環境での鍵なし接続（Cloudflare Beta）

検証用 Worker のみに `OMO_IDANA_BILLING_AUTH=federated` と Google Cloud の `federated_credentials` バインディング `OMOIDANA_BILLING_GCP` を設定します。未指定なら既存のサービスアカウント方式は変わりません。フェデレーションを選んだ場合、バインディングが無い・アクセス拒否でも JSON 鍵へは戻りません。

1. 最初は本番と独立した、請求対象が特定できる検証用データセットまたは許可済みの限定ビューを選びます。帰属と開始日が確認できるまでは専用フラグを付けません。検証用と本番の IAM を混ぜません。
2. Google Cloud の Workload Identity Federation に Cloudflare の `/federated` 発行元を登録し、検証用 Worker の正確な ID に絞ります。クエリ用プロジェクトで BigQuery Job User、検証用の対象ビューだけに Data Viewer を付けます。課金管理、データ更新、Gemini 呼び出し権限や長期鍵は不要です。
3. ライブで最初に疎通する際は、同じ限定フィルターを使った BigQuery dry run だけでアクセス・推定スキャン量を確認します。通常の集計はクエリ料金が生じ得るので、上限と合意済みの課金範囲を確認してから実行します。

現時点のテストは模擬バインディングで、鍵・JWT・Authorization ヘッダーをアプリに渡さず、検証済み BigQuery ホストだけに接続することを確認。実際の請求データ・Google Cloud の権限・Cloudflare Beta 環境での疎通は未確認です。設定例と対象 CLI は [Cloudflare 公式手順](https://developers.cloudflare.com/workers/configuration/federated-credentials/google-cloud/) を参照してください。
