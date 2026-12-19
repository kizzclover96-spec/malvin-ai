package com.malvin.anthonyconsole;
import java.io.*;
import java.util.Base64;

// Offline test process only. Does not open a device, authorize a session or access the owner store.
public final class AntpFixture {
    public static void main(String[] args) throws Exception {
        BufferedReader in=new BufferedReader(new InputStreamReader(System.in));
        byte[] image=Base64.getDecoder().decode(in.readLine());
        Phase1Antp client=new Phase1Antp(frame->{
            System.out.println(Base64.getEncoder().encodeToString(frame));
            return Base64.getDecoder().decode(in.readLine());
        });
        client.install(image,(digest,id)->{
            if (!digest.equals(args[0])||!id.equals(args[1]))throw new SecurityException("Wrong fixture scope");
        });
    }
}
