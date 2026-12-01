const supabaseClient = window.supabaseClient;

const recoveryForm =
    document.getElementById("recoveryForm");


if (recoveryForm) {

    const message =
        document.getElementById("message");

    const recoverBtn =
        document.getElementById("recoverBtn");


    recoveryForm.addEventListener("submit", async (event) => {

        event.preventDefault();

        const email =
            document
                .getElementById("email")
                .value
                .trim();


        message.textContent = "";


        if (!email) {
            message.textContent =
                "ایمیلت را وارد کن.";

            return;
        }


        recoverBtn.disabled = true;
        recoverBtn.textContent = "در حال ارسال…";


        try {

            const { error } =
                await supabaseClient.auth.resetPasswordForEmail(
                    email,
                    {
                        redirectTo:
                            `${window.location.origin}/reset-password`
                    }
                );


            if (error) {

                console.error(
                    "Supabase reset error:",
                    error
                );

                message.textContent =
                    error.message;

                return;
            }


            message.textContent =
                "لینک بازیابی رمز عبور ارسال شد. ایمیلت را بررسی کن.";


        } catch (error) {

            console.error(
                "Unexpected error:",
                error
            );

            message.textContent =
                "مشکلی پیش آمد. دوباره تلاش کن.";

        } finally {

            recoverBtn.disabled = false;
            recoverBtn.textContent =
                "بازیابی رمز عبور";
        }

    });

}
