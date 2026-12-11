package org.teavm.classlib.java.security;
/** Returned object fails only when used (no RSA in this test). */
public class TKeyFactory { private final String alg; private TKeyFactory(String a) { alg = a; }
  public static TKeyFactory getInstance(String a) { return new TKeyFactory(a); }
  public String getAlgorithm() { return alg; }
  public java.security.PublicKey generatePublic(java.security.spec.KeySpec s) { throw new UnsupportedOperationException("KeyFactory " + alg); }
  public java.security.PrivateKey generatePrivate(java.security.spec.KeySpec s) { throw new UnsupportedOperationException("KeyFactory " + alg); } }
