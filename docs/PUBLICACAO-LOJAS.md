# App SOS Tecnoar nas lojas

Situação em 23/12/2026. Só o app SOS vai para as lojas; o Checklist é site.
Pacote: `br.com.tecnoarsistemas.sos`, versão 1.0 (1).

## Pronto no código

| Exigência | Onde está |
| --- | --- |
| Aviso com o app fechado | `src/notificacoes/nativo.ts`, função `push` (`nativo.ts`) |
| Excluir a conta sem ter o app (Google) | `sos.tecnoarsistemas.com.br/excluir-conta` |
| Denunciar resposta da IA (Google) | sob cada resposta; a central vê em Configurações SOS |
| Permissão antes de enviar dados à IA (Apple) | `app/src/comum/PermissaoIA.tsx`; a função `sos-ia` recusa o cliente sem ela |
| Privacidade do iPhone | `PrivacyInfo.xcprivacy`, `App.entitlements` |

## Ordem para publicar

1. Migração `20261228_app_nas_lojas.sql`.
2. Funções `push` (com `nativo.ts`) e `sos-ia`.
3. Site do SOS e do Checklist.
4. Pacote das lojas.

Os itens 1 a 3 foram feitos em 23/12/2026. Fora dessa ordem a Tecno IA do cliente para: site e função novos perguntam ao
banco pela permissão.

## Ligar os avisos

**Android.** Criar o projeto no Firebase, cadastrar o app com o pacote acima e
baixar `google-services.json` para `android/app/` (o git ignora). Gerar a chave
da conta de serviço e pôr o JSON em base64 na variável `FCM_CONTA_SERVICO` da
função `push`.

**iPhone.** Na conta Apple, ligar Push Notifications no app e criar uma chave
APNs (.p8). Variáveis da função: `APNS_CHAVE` (a .p8 em base64), `APNS_CHAVE_ID`,
`APNS_TIME_ID`; `APNS_AMBIENTE=teste` só para app instalado pelo Xcode.

Na VPS, pôr o valor no `/opt/supabase/.env` **e** listar cada nome em
`functions: environment:` do `docker-compose.yml`: o contêiner só recebe o que
está ali. Depois, `docker compose up -d functions`.

Depois de pôr o `google-services.json`, rodar **`npm run nativo` antes do
Gradle**. O site embutido precisa saber que o Firebase existe: sem o arquivo ele
não chama o registro, porque isso derruba o app. Não gerar os dois sites ao
mesmo tempo: o do Checklist limpa `dist/`, onde fica o do app.

Prova final: Perfil ou Conta → Testar notificação, com o app no celular.

## Assinatura do Android

Criar `android/keystore.properties` (ignorado pelo git) com `storeFile`,
`storePassword`, `keyAlias` e `keyPassword`. Sem ele, `app-release.aab` sai sem
assinatura. Guardar cópia da chave fora do computador: sem ela não se atualiza
o app.

## Verificado

- `npm run test:lojas` e `npm run test:sos`: assinatura e corpo dos envios, nada
  sai para a IA sem permissão, aparelho troca de dono, denúncia e limites.
- Gradle conclui o APK e o `.aab`. API alvo 36, páginas de 16 KB.
- Emulador Android 14, sem Firebase: abre, entra, usa, sai e não cai.
- Com Firebase de mentira: convite, janela do Android, canais criados, falha de
  registro avisada na tela; aviso simulado aparece e o toque abre a tela certa.
- Localização, mapa e botão voltar.

## Não verificado

- **Entrega real de aviso**: depende das contas do Firebase e da Apple.
- Tudo do iPhone: não há Mac, o projeto não foi compilado.
- Aparelho real, rastreio com a tela desligada, câmera e microfone.
- `@capacitor-community/background-geolocation` foi feito para o Capacitor 7 e
  o projeto usa o 8: testar o rastreio em aparelho antes de publicar.
- O emulador fecha sozinho com vídeo por software; usar `-gpu host`.

## Depende da Tecnoar

- Conta de desenvolvedor no Google Play e na Apple, no nome da empresa. Conta
  pessoal no Google exige 12 testadores por 14 dias.
- Projeto no Firebase e chave de assinatura.
- Mac com Xcode 26, ou serviço que compile por ele.
- Conta de teste (cliente e mecânico) para os revisores, vídeo do rastreio para
  a declaração de localização do Google e capturas de tela.
- Decidir: o mecânico pode mandar à IA a conversa e a foto do chamado do cliente
  sem que o cliente tenha permitido. Hoje vale só a permissão do mecânico.
