package senqx.blastirmish;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.games.*;

@CapacitorPlugin(name="RankedIdentity")
public class RankedIdentity extends Plugin {
    @Override public void load() { PlayGamesSdk.initialize(getContext()); }

    @PluginMethod public void authorize(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            GamesSignInClient client = PlayGames.getGamesSignInClient(getActivity());
            boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", false));
            (interactive ? client.signIn() : client.isAuthenticated())
                .addOnSuccessListener(auth -> {
                    if (!auth.isAuthenticated()) {
                        call.resolve(new JSObject().put("authenticated", false));
                        return;
                    }
                    client.requestServerSideAccess(getContext().getString(R.string.play_games_client_id), false)
                        .addOnSuccessListener(code -> call.resolve(new JSObject().put("authenticated", true)
                            .put("code", code).put("origin", getContext().getString(R.string.ranked_origin))))
                        .addOnFailureListener(err -> call.reject("Google Play Games could not authorize ranked play."));
                }).addOnFailureListener(err -> call.reject("Could not sign in with Google Play Games."));
        });
    }
}
