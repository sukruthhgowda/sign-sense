<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep the welcome page at `/` and the camera/training experience at `/workspace`; camera access must follow an explicit user action.
- Keep hand features browser-side and compatible with the existing 126-value dataset; distance-based sample matching supplements classifier confidence to reject unknown signs.
- Run classifier training in a browser worker to keep tracking and interface controls responsive.
- Keep decorative motion CSS-driven and honor reduced-motion preferences; it must not add work to hand tracking or start camera access.
